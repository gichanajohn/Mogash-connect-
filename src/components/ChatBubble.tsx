import {
  AlertCircle,
  Check,
  CheckCheck,
  Clock,
  Disc3,
  Eye,
  Gamepad2,
  Loader2,
  MoreHorizontal,
  Phone,
  PhoneMissed,
  Radio,
  Reply,
  RotateCcw,
  SmilePlus,
  Swords,
  Trophy,
  Video,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatMessageTime } from '../lib/timeUtils';
import type { ChatMemberProfile, ChatMessage, MessageReaction } from '../lib/types';
import { Avatar } from './Avatar';
import { RichText } from './RichText';
import { VerifiedBadge } from './VerifiedBadge';
import { ReplyPreview } from './chat/ReplyPreview';
import { SharedPostCard } from './chat/SharedPostCard';
import { VoiceBubble } from './chat/VoiceBubble';

interface ChatBubbleProps {
  message: ChatMessage;
  isMine: boolean;
  isGroup: boolean;
  currentUserId?: string;
  showSenderHeader: boolean;
  showTime: boolean;
  sender?: ChatMemberProfile;
  replyTarget?: ChatMessage;
  replyTargetSender?: ChatMemberProfile;
  reactions?: MessageReaction[];
  readStatus?: 'seen' | 'delivered' | null;
  highlighted?: boolean;
  onImageClick: (url: string) => void;
  onRetry: (tempId: string) => void;
  onReply: (message: ChatMessage) => void;
  onOpenActions: (message: ChatMessage) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onJumpToMessage?: (messageId: string) => void;
  onCallBack?: (mode: 'audio' | 'video') => void;
  bubbleMineClass?: string;
  bubbleOtherClass?: string;
}

export function ChatBubble({
  message,
  isMine,
  isGroup,
  currentUserId,
  showSenderHeader,
  showTime,
  sender,
  replyTarget,
  replyTargetSender,
  reactions = [],
  readStatus = null,
  highlighted = false,
  onImageClick,
  onRetry,
  onReply,
  onOpenActions,
  onToggleReaction,
  onJumpToMessage,
  onCallBack,
  bubbleMineClass,
  bubbleOtherClass,
}: ChatBubbleProps) {
  const navigate = useNavigate();
  const pressTimerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<number>(0);
  const gestureHandledRef = useRef(false);
  const [swipeOffset, setSwipeOffset] = useState(0);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current !== null) {
        window.clearTimeout(pressTimerRef.current);
      }
    };
  }, []);

  const imageUrl = message.media_url || message.localPreviewUrl;
  const senderName = sender?.display_name || sender?.username || 'Friend';

  const groupedReactions = useMemo(() => {
    const map = new Map<string, { emoji: string; count: number; mine: boolean }>();
    for (const r of reactions) {
      const entry = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
      entry.count += 1;
      if (currentUserId && r.user_id === currentUserId) {
        entry.mine = true;
      }
      map.set(r.emoji, entry);
    }
    return Array.from(map.values());
  }, [currentUserId, reactions]);

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (message.clientStatus === 'sending') return;
    gestureHandledRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    clearPressTimer();
    if (e.pointerType === 'touch') {
      pressTimerRef.current = window.setTimeout(() => {
        pressTimerRef.current = null;
        gestureHandledRef.current = true;
        onOpenActions(message);
      }, 460);
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!startPosRef.current) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;

    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearPressTimer();
    }

    // Swipe right to reply
    if (dx > 8 && Math.abs(dy) < 28) {
      setSwipeOffset(Math.min(68, dx * 0.6));
    }
  };

  const handlePointerUp = () => {
    clearPressTimer();
    if (swipeOffset >= 42) {
      gestureHandledRef.current = true;
      onReply(message);
    }
    setSwipeOffset(0);
    startPosRef.current = null;
  };

  const handleBubbleClick = () => {
    if (message.clientStatus === 'sending') return;
    if (gestureHandledRef.current) {
      gestureHandledRef.current = false;
      return;
    }
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      onToggleReaction(message.id, '❤️');
    } else {
      lastTapRef.current = now;
    }
  };

  const onlyMediaCard =
    (Boolean(imageUrl) || Boolean(message.post_id) || Boolean(message.story_id)) &&
    !message.body &&
    !message.audio_url &&
    !replyTarget;

  const callLogMeta = useMemo(() => {
    if (
      !message.body ||
      imageUrl ||
      message.audio_url ||
      message.post_id ||
      message.story_id ||
      replyTarget
    ) {
      return null;
    }
    const text = message.body.trim();
    if (text.startsWith('📹 Video call')) {
      return {
        kind: 'video' as const,
        missed: false,
        title: 'Video call',
        subtitle: text.includes('·') ? text.split('·')[1]?.trim() ?? '' : 'Ended',
      };
    }
    if (text === '📹 Missed video call') {
      return {
        kind: 'video' as const,
        missed: true,
        title: 'Missed video call',
        subtitle: onCallBack ? 'Tap to call back' : 'Tap video button above to call back',
      };
    }
    if (text.startsWith('📞 Audio call')) {
      return {
        kind: 'audio' as const,
        missed: false,
        title: 'Audio call',
        subtitle: text.includes('·') ? text.split('·')[1]?.trim() ?? '' : 'Ended',
      };
    }
    if (text === '📞 Missed audio call') {
      return {
        kind: 'audio' as const,
        missed: true,
        title: 'Missed audio call',
        subtitle: onCallBack ? 'Tap to call back' : 'Tap phone button above to call back',
      };
    }
    return null;
  }, [imageUrl, message.audio_url, message.body, message.post_id, message.story_id, onCallBack, replyTarget]);

  const liveInviteMeta = useMemo(() => {
    if (!message.body || imageUrl || message.audio_url || message.post_id || message.story_id) {
      return null;
    }
    const match = message.body.match(/\/live\/([A-Za-z0-9_-]+)/);
    if (!match?.[1]) return null;
    const roomId = match[1];
    const cleanNote = message.body
      .replace(/https?:\/\/[^\s]*\/live\/[A-Za-z0-9_-]+[^\s]*/g, '')
      .replace(/^🔴\s*/, '')
      .trim();
    return {
      roomId,
      note: cleanNote || 'Tap to join the live stream!',
    };
  }, [imageUrl, message.audio_url, message.body, message.post_id, message.story_id]);

  const gameInviteMeta = useMemo(() => {
    if (!message.body || imageUrl || message.audio_url || message.post_id || message.story_id) {
      return null;
    }
    const match = message.body.match(
      /\/games\/(imposter-duel|song-clip-duel|super-tournament|trivia-master|sheng-quiz|guess-footballer|emoji-guess|caption-this|tap-battle|truth-or-dare|would-you-rather|never-have-i-ever|guess-arena)(\?[^\s]*)?/i
    );
    if (!match?.[1]) return null;
    const slug = match[1].toLowerCase();
    const queryStr = match[2] ?? '';
    const params = new URLSearchParams(queryStr.startsWith('?') ? queryStr.slice(1) : queryStr);
    const roomCode = (params.get('room') || params.get('code') || '').trim().toUpperCase().slice(0, 12);

    const catalog: Record<string, { title: string; badge: string; cta: string; accent: string }> = {
      'imposter-duel': {
        title: 'Imposter Word Duel',
        badge: '1v1 Live Spy',
        cta: roomCode ? `Join Duel ${roomCode} →` : 'Play 1v1 Duel →',
        accent: 'from-rose-500 to-violet-600',
      },
      'song-clip-duel': {
        title: 'Song Clip Duel',
        badge: '1v1 Live Audio',
        cta: roomCode ? `Join Duel ${roomCode} →` : 'Play Audio Duel →',
        accent: 'from-emerald-500 to-cyan-600',
      },
      'super-tournament': {
        title: 'Super Tournament',
        badge: 'Live Cup',
        cta: roomCode ? `Join Cup ${roomCode} →` : 'Enter Tournament →',
        accent: 'from-amber-500 via-pink-500 to-violet-600',
      },
      'trivia-master': {
        title: 'Trivia Master',
        badge: 'Quiz Challenge',
        cta: 'Accept Quiz →',
        accent: 'from-sky-500 to-blue-600',
      },
      'sheng-quiz': {
        title: 'Sheng Quiz',
        badge: 'Kenya Vibes',
        cta: 'Test Your Sheng →',
        accent: 'from-amber-500 to-orange-600',
      },
      'guess-footballer': {
        title: 'Guess Footballer',
        badge: 'Sports Challenge',
        cta: 'Beat This Score →',
        accent: 'from-emerald-500 to-teal-600',
      },
      'emoji-guess': {
        title: 'Emoji Guess',
        badge: 'Puzzle Challenge',
        cta: 'Decode Now →',
        accent: 'from-violet-500 to-fuchsia-600',
      },
      'caption-this': {
        title: 'Caption This',
        badge: 'Comedy Arena',
        cta: 'Drop Caption →',
        accent: 'from-pink-500 to-rose-500',
      },
      'tap-battle': {
        title: 'Tap Battle',
        badge: 'Speed Reflex',
        cta: 'Beat My Speed →',
        accent: 'from-rose-500 to-pink-600',
      },
      'truth-or-dare': {
        title: 'Truth or Dare',
        badge: 'Party Prompt',
        cta: 'Play Truth or Dare →',
        accent: 'from-pink-500 to-violet-600',
      },
      'would-you-rather': {
        title: 'Would You Rather',
        badge: 'Party Dilemma',
        cta: 'Pick Your Side →',
        accent: 'from-cyan-500 to-sky-600',
      },
      'never-have-i-ever': {
        title: 'Never Have I Ever',
        badge: 'Party Classic',
        cta: 'Confess Now →',
        accent: 'from-fuchsia-500 to-purple-600',
      },
      'guess-arena': {
        title: 'Guess Arena',
        badge: 'Multiplayer',
        cta: 'Enter Arena →',
        accent: 'from-violet-600 to-indigo-600',
      },
    };

    const meta = catalog[slug] ?? {
      title: 'Game Challenge',
      badge: 'Challenge',
      cta: 'Play Now →',
      accent: 'from-pink-500 to-violet-600',
    };

    const cleanNote = message.body
      .replace(/https?:\/\/[^\s]*\/games\/[a-z-]+(?:\?[^\s]*)?/gi, '')
      .replace(/\/games\/[a-z-]+(?:\?[^\s]*)?/gi, '')
      .replace(/^[⚔️🎮🎵🕵️🏆]+\s*/, '')
      .trim();

    return {
      slug,
      targetPath: `/games/${slug}${queryStr}`,
      roomCode,
      note: cleanNote || 'You have been challenged to play!',
      ...meta,
    };
  }, [imageUrl, message.audio_url, message.body, message.post_id, message.story_id]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className={`group relative flex w-full ${isMine ? 'justify-end' : 'justify-start'} ${
        highlighted ? 'rounded-2xl ring-2 ring-[#EC4899]/60 bg-[#EC4899]/10 p-1' : ''
      }`}
    >
      {swipeOffset > 12 && (
        <div
          style={{ opacity: Math.min(1, swipeOffset / 45) }}
          className="absolute left-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-black/10 dark:bg-white/15 text-[#EC4899]"
        >
          <Reply size={15} />
        </div>
      )}

      <div
        style={{ transform: swipeOffset > 0 ? `translateX(${swipeOffset}px)` : undefined }}
        className={`flex max-w-[82%] items-end gap-2 transition-transform duration-100 ${
          isMine ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        {isGroup && !isMine && (
          <div className="w-8 shrink-0">
            {showSenderHeader ? (
              <Avatar src={sender?.avatar_url} name={senderName} size="sm" className="!h-8 !w-8" />
            ) : null}
          </div>
        )}

        <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
          {isGroup && !isMine && showSenderHeader && (
            <span className="mb-1 inline-flex items-center gap-1 px-1 text-[11px] font-semibold text-[#76768C] dark:text-[#9898B0]">
              <span>{senderName}</span>
              {sender?.is_verified && <VerifiedBadge size={11} />}
            </span>
          )}

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              clearPressTimer();
              setSwipeOffset(0);
              startPosRef.current = null;
            }}
            onPointerLeave={() => {
              clearPressTimer();
            }}
            onClick={handleBubbleClick}
            onContextMenu={(e) => {
              if (message.clientStatus === 'sending') return;
              e.preventDefault();
              onOpenActions(message);
            }}
            className={`relative overflow-hidden select-text ${
              isMine
                ? bubbleMineClass
                  ? `rounded-2xl rounded-br-sm text-white shadow-sm ${bubbleMineClass}`
                  : 'rounded-2xl rounded-br-sm bg-brand-gradient text-white shadow-sm'
                : bubbleOtherClass
                  ? `rounded-2xl rounded-bl-sm ${bubbleOtherClass}`
                  : 'rounded-2xl rounded-bl-sm border border-black/6 dark:border-white/8 bg-white dark:bg-[#1B1B27] text-[#111118] dark:text-[#F5F5FA]'
            } ${onlyMediaCard ? 'p-1.5' : 'px-3.5 py-2.5'}`}
          >
            {/* Quoted Reply Inside Bubble */}
            {replyTarget && (
              <ReplyPreview
                variant="bubble"
                message={replyTarget}
                sender={replyTargetSender}
                isOwnMessage={replyTarget.sender_id === currentUserId}
                bubbleIsMine={isMine}
                onJumpToMessage={onJumpToMessage}
              />
            )}

            {/* Shared Post or Story Reply */}
            <SharedPostCard
              postId={message.post_id}
              storyId={message.story_id}
              isMine={isMine}
              hasBody={Boolean(message.body)}
            />

            {/* Image Attachment */}
            {imageUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onImageClick(imageUrl);
                }}
                className={`block overflow-hidden rounded-xl cursor-pointer ${
                  message.body ? 'mb-2' : ''
                }`}
              >
                <img
                  src={imageUrl}
                  alt="Shared in chat"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="max-h-64 w-full max-w-[240px] object-cover"
                />
              </button>
            )}

            {/* Voice Note Bubble */}
            {message.audio_url && (
              <VoiceBubble
                audioUrl={message.audio_url}
                durationSeconds={message.audio_seconds}
                isMine={isMine}
              />
            )}

            {/* Call Log Card, Live Card, Game Challenge Card OR Text Body */}
            {liveInviteMeta ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/live/${encodeURIComponent(liveInviteMeta.roomId)}`);
                }}
                className={`flex min-w-[210px] items-center gap-2.5 rounded-xl p-2 text-left transition-transform active:scale-[0.98] cursor-pointer ${
                  isMine
                    ? 'bg-white/18 text-white'
                    : 'bg-rose-500/10 border border-rose-500/25 text-[#111118] dark:text-white'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-rose-500 to-pink-600 text-white shadow-sm">
                  <Radio size={18} className="animate-pulse" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`text-[11px] font-black uppercase tracking-wider ${isMine ? 'text-white' : 'text-rose-500'}`}>
                    LIVE Broadcast
                  </p>
                  <p className={`truncate text-xs font-semibold ${isMine ? 'text-white/95' : 'text-[#111118] dark:text-white'}`}>
                    {liveInviteMeta.note}
                  </p>
                  <p className={`text-[10.5px] font-bold ${isMine ? 'text-white/80' : 'text-rose-500 dark:text-rose-400'}`}>
                    Tap to join live →
                  </p>
                </div>
              </button>
            ) : gameInviteMeta ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(gameInviteMeta.targetPath);
                }}
                className={`flex min-w-[228px] max-w-[270px] flex-col gap-2.5 rounded-2xl p-2.5 text-left transition-transform active:scale-[0.98] cursor-pointer ${
                  isMine
                    ? 'bg-white/16 text-white'
                    : 'border border-[#EC4899]/25 bg-[#F6F6FA] dark:bg-[#101018] text-[#111118] dark:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${gameInviteMeta.accent} text-white shadow-sm`}
                  >
                    {gameInviteMeta.slug === 'super-tournament' ? (
                      <Trophy size={18} />
                    ) : gameInviteMeta.slug === 'song-clip-duel' ? (
                      <Disc3 size={18} />
                    ) : gameInviteMeta.slug === 'imposter-duel' ? (
                      <Eye size={18} />
                    ) : gameInviteMeta.slug.includes('quiz') || gameInviteMeta.slug === 'trivia-master' ? (
                      <Swords size={18} />
                    ) : (
                      <Gamepad2 size={18} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[10.5px] font-extrabold uppercase tracking-wider ${
                        isMine ? 'text-white/85' : 'text-[#EC4899]'
                      }`}
                    >
                      {gameInviteMeta.badge}
                    </p>
                    <p className="truncate font-display text-sm font-extrabold leading-tight">
                      {gameInviteMeta.title}
                    </p>
                  </div>
                </div>
                {gameInviteMeta.note && (
                  <p
                    className={`text-xs leading-snug line-clamp-2 ${
                      isMine ? 'text-white/90' : 'text-[#525266] dark:text-[#B4B4C7]'
                    }`}
                  >
                    {gameInviteMeta.note}
                  </p>
                )}
                <div
                  className={`flex min-h-[36px] w-full items-center justify-center rounded-xl px-3 text-xs font-extrabold ${
                    isMine
                      ? 'bg-white text-[#111118]'
                      : `bg-gradient-to-r ${gameInviteMeta.accent} text-white shadow-sm`
                  }`}
                >
                  {gameInviteMeta.cta}
                </div>
              </button>
            ) : callLogMeta ? (
              <div
                onClick={
                  callLogMeta.missed && onCallBack
                    ? (e) => {
                        e.stopPropagation();
                        onCallBack(callLogMeta.kind);
                      }
                    : undefined
                }
                role={callLogMeta.missed && onCallBack ? 'button' : undefined}
                tabIndex={callLogMeta.missed && onCallBack ? 0 : undefined}
                onKeyDown={
                  callLogMeta.missed && onCallBack
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onCallBack(callLogMeta.kind);
                        }
                      }
                    : undefined
                }
                className={`flex items-center gap-2.5 pr-1 ${
                  callLogMeta.missed && onCallBack ? 'cursor-pointer' : ''
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    callLogMeta.missed
                      ? isMine
                        ? 'bg-white/20 text-white'
                        : 'bg-rose-500/15 text-rose-500'
                      : isMine
                        ? 'bg-white/20 text-white'
                        : 'bg-[#EC4899]/15 text-[#EC4899]'
                  }`}
                >
                  {callLogMeta.missed ? (
                    <PhoneMissed size={16} />
                  ) : callLogMeta.kind === 'video' ? (
                    <Video size={16} />
                  ) : (
                    <Phone size={16} />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold leading-tight">{callLogMeta.title}</p>
                  {callLogMeta.subtitle && (
                    <p
                      className={`text-[11px] tabular-nums ${
                        isMine ? 'text-white/80' : 'text-[#76768C] dark:text-[#9898B0]'
                      }`}
                    >
                      {callLogMeta.subtitle}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              message.body && (
                <p className="whitespace-pre-wrap break-words text-[14.5px] leading-snug">
                  <RichText text={message.body} allowLinks inverted={isMine} />
                </p>
              )
            )}
          </div>

          {/* Reaction Chips Under Bubble */}
          {groupedReactions.length > 0 && (
            <div
              className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}
            >
              {groupedReactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onToggleReaction(message.id, r.emoji)}
                  className={`inline-flex min-h-[24px] items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition-transform active:scale-95 cursor-pointer ${
                    r.mine
                      ? 'border-[#EC4899]/60 bg-[#EC4899]/15 text-[#EC4899]'
                      : 'border-black/10 dark:border-white/12 bg-white dark:bg-[#15151F] text-[#111118] dark:text-[#F5F5FA]'
                  }`}
                >
                  <span>{r.emoji}</span>
                  {r.count > 1 && <span className="tabular-nums">{r.count}</span>}
                </button>
              ))}
            </div>
          )}

          {/* Timestamp / Edited / Read Receipt */}
          {(showTime || message.clientStatus || message.edited_at || readStatus) && (
            <div className="mt-1 flex items-center gap-1.5 px-1 text-[10.5px] text-[#76768C] dark:text-[#9898B0]">
              {message.clientStatus === 'sending' ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 size={10} className="animate-spin" />
                  <span>Sending...</span>
                </span>
              ) : message.clientStatus === 'queued' ? (
                <span className="inline-flex items-center gap-1 text-amber-500">
                  <Clock size={10} />
                  <span>Waiting for signal</span>
                </span>
              ) : message.clientStatus === 'failed' ? (
                <button
                  type="button"
                  onClick={() => onRetry(message.id)}
                  className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:underline cursor-pointer"
                >
                  <AlertCircle size={11} />
                  <span>Failed</span>
                  <RotateCcw size={10} />
                  <span>Retry</span>
                </button>
              ) : (
                <>
                  {message.edited_at && <span className="italic">edited</span>}
                  {showTime && (
                    <span className="tabular-nums">{formatMessageTime(message.created_at)}</span>
                  )}
                  {readStatus === 'seen' ? (
                    <span className="inline-flex items-center gap-0.5 font-bold text-brand-gradient">
                      <CheckCheck size={13} className="text-[#EC4899]" />
                      <span>Seen</span>
                    </span>
                  ) : readStatus === 'delivered' ? (
                    <span className="inline-flex items-center gap-0.5">
                      <Check size={12} />
                      <span>Delivered</span>
                    </span>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>

        {/* Desktop hover quick-action pill (React / Reply / More) */}
        {!message.clientStatus && (
          <div className="hidden md:flex shrink-0 items-center gap-0.5 self-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => onToggleReaction(message.id, '❤️')}
              aria-label="React with heart"
              title="Like"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#76768C] hover:bg-black/6 dark:hover:bg-white/10 hover:text-[#EC4899] cursor-pointer"
            >
              <SmilePlus size={14} />
            </button>
            <button
              type="button"
              onClick={() => onReply(message)}
              aria-label="Reply to message"
              title="Reply"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#76768C] hover:bg-black/6 dark:hover:bg-white/10 hover:text-[#EC4899] cursor-pointer"
            >
              <Reply size={14} />
            </button>
            <button
              type="button"
              onClick={() => onOpenActions(message)}
              aria-label="More message actions"
              title="More"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#76768C] hover:bg-black/6 dark:hover:bg-white/10 hover:text-[#111118] dark:hover:text-white cursor-pointer"
            >
              <MoreHorizontal size={14} />
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
