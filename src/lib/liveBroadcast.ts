import type { LiveBeautyState } from './liveBeauty';

export type LiveAudience = 'everyone' | 'close_friends';

export type LiveRole = 'host' | 'cohost' | 'viewer';

export type LiveStageLayout =
  | 'solo'
  | 'split-vertical'
  | 'split-horizontal'
  | 'pip-corner'
  | 'pip-host-small'
  | 'spotlight'
  | 'card-frame'
  | 'dual-rounded'
  | 'guest-box-4'
  | 'guest-box-8';

export const MAX_LIVE_GUESTS = 8;

export const LIVE_STAGE_LAYOUTS: Array<{
  id: LiveStageLayout;
  label: string;
  description: string;
  needsCoHost?: boolean;
}> = [
  { id: 'solo', label: 'Full', description: 'Full-screen portrait' },
  { id: 'card-frame', label: 'Studio Card', description: 'Framed desk w/ glow' },
  { id: 'split-vertical', label: 'Top / Bottom', description: 'Classic dual split', needsCoHost: true },
  { id: 'split-horizontal', label: 'Side by Side', description: 'PK battle columns', needsCoHost: true },
  { id: 'dual-rounded', label: 'Twin Cards', description: 'Floating glass cards', needsCoHost: true },
  { id: 'pip-corner', label: 'Guest PiP', description: 'Guest floating corner', needsCoHost: true },
  { id: 'pip-host-small', label: 'Host PiP', description: 'Host floating corner', needsCoHost: true },
  { id: 'spotlight', label: 'Spotlight', description: 'Big host, wide guest', needsCoHost: true },
  { id: 'guest-box-4', label: 'Party 4-Box', description: '4-box multi-guest' },
  { id: 'guest-box-8', label: 'Guest Box 8', description: 'Up to 8 guest boxes' },
];

export interface LiveGuestParticipant {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified?: boolean;
  micMuted?: boolean;
  joinedAtMs?: number;
}

export interface LiveQuestionItem {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  text: string;
  createdAtMs: number;
}

export interface LiveHypeCountdown {
  id: string;
  label: string;
  endsAtMs: number;
  durationSec: number;
}

export interface LiveGoal {
  title: string;
  target: number;
  current: number;
  reachedAnnounced?: boolean;
}

export interface LiveGiftSupporter {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  totalValue: number;
  giftCount: number;
}

export interface LiveGiftEvent {
  id: string;
  giftId: string;
  senderId: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string | null;
  recipientId: string;
  recipientName: string;
  recipientRole: 'host' | 'cohost';
  comboCount: number;
  amount: number; // gem cost (0 for free cheers)
  energyValue: number; // score value for goals/battles (min 1)
  createdAtMs: number;
}

export interface LivePKBattle {
  id: string;
  active: boolean;
  hostId: string;
  hostName: string;
  hostScore: number;
  coHostId: string;
  coHostName: string;
  coHostScore: number;
  startedAtMs: number;
  endsAtMs: number;
  durationSec: number;
  winnerId?: string | null; // 'draw' | hostId | coHostId | null
}

export interface LivePollOption {
  id: string;
  label: string;
  votes: number;
}

export interface LivePoll {
  id: string;
  question: string;
  options: LivePollOption[];
  closed: boolean;
  createdAtMs: number;
}

export interface LiveBroadcastMeta {
  roomId: string;
  hostId: string;
  hostUsername: string;
  hostDisplayName: string;
  hostAvatarUrl: string | null;
  hostVerified: boolean;
  title: string;
  audience: LiveAudience;
  startedAtMs: number;
  viewerCount: number;
  likesCount?: number;
  filterId: string;
  stageLayout?: LiveStageLayout;
  beauty?: LiveBeautyState;
  coHostId?: string | null;
  coHostDisplayName?: string | null;
  coHostUsername?: string | null;
  coHostAvatarUrl?: string | null;
  guests?: LiveGuestParticipant[];
  totalGiftScore?: number;
  totalGems?: number;
  goal?: LiveGoal | null;
  pkBattle?: LivePKBattle | null;
  activePoll?: LivePoll | null;
  pinnedQuestion?: LiveQuestionItem | null;
  announcement?: string | null;
  hypeCountdown?: LiveHypeCountdown | null;
}

export interface LiveViewerInfo {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  joinedAtMs: number;
  role: LiveRole;
}

export interface LiveChatMessage {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  text: string;
  kind: 'comment' | 'join' | 'cohost_event' | 'system' | 'gift';
  giftEmoji?: string;
  giftCombo?: number;
  createdAtMs: number;
}

export interface LiveReactionBurst {
  id: string;
  emoji: string;
  xPct: number;
  createdAtMs: number;
}

export interface LiveCoHostRequest {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  requestedAtMs: number;
}

export const LIVE_LOBBY_CHANNEL = 'tc-live-lobby-v1';

export function getLiveRoomChannelName(roomId: string): string {
  return `tc-live-room:${roomId}`;
}

export const LIVE_REACTION_EMOJIS = ['❤️', '🔥', '😂', '👏', '💯', '😍'] as const;

export function formatLiveDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
