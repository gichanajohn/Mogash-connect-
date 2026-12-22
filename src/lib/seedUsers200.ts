// Seed accounts and demo data have been removed.
// Exported stubs preserve type compatibility for callers.
import type {
  ClassItem,
  ClassMemberItem,
  DatingCandidate,
  DatingProfile,
  FeedPost,
  PeopleDirectoryItem,
  PersonSummary,
  PostComment,
  Profile,
  ProfileStats,
  RingStyle,
  StoryGroup,
  WhatsappVisibility,
} from './types';

export interface SeedUserRecord {
  num: number;
  id: string;
  email: string;
  username: string;
  display_name: string;
  gender_code: 'M' | 'F';
  date_of_birth: string;
  county: string;
  relation_label: string;
  avatar_url: string;
  bio: string;
  phone: string;
  whatsapp: string;
  whatsapp_visibility: WhatsappVisibility;
  xp: number;
  is_verified: boolean;
  ring_style: RingStyle | null;
  custom_title: string | null;
  classes_joined: string[];
  created_at: string;
  dating: Omit<DatingProfile, 'user_id'> | null;
}

export interface SeedPostRecord {
  id: string;
  user_id: string;
  media_url: string;
  caption: string;
  location: string;
  class_id: string | null;
  created_at: string;
  likes_count: number;
  comments_count: number;
}

export interface SeedCommentRecord {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
}

export function isSeedUserId(_userId: string | undefined | null): boolean {
  return false;
}

export function getSeedUserRecord(_userId: string): SeedUserRecord | null {
  return null;
}

export function toSeedProfile(_userId: string): Profile | null {
  return null;
}

export function getSeedProfileStats(userId: string): ProfileStats {
  return {
    user_id: userId,
    followers_count: 0,
    following_count: 0,
    posts_count: 0,
    i_follow: false,
  };
}

export function getSeedFollowList(
  _userId: string,
  _kind: 'followers' | 'following'
): PersonSummary[] {
  return [];
}

export function getSeedFeedPostsForUser(_userId: string): FeedPost[] {
  return [];
}

export function getAllSeedFeedPosts(): FeedPost[] {
  return [];
}

export function getSeedPostById(_postId: string): FeedPost | null {
  return null;
}

export function getSeedCommentsForPost(_postId: string): PostComment[] {
  return [];
}

export function getSeedPeopleDirectory(): PeopleDirectoryItem[] {
  return [];
}

export function getSeedClasses(): ClassItem[] {
  return [];
}

export function getSeedClassMembers(_classId: string): ClassMemberItem[] {
  return [];
}

export function getSeedClassPosts(_classId: string): FeedPost[] {
  return [];
}

export function getSeedStoryGroups(): StoryGroup[] {
  return [];
}

export function getSeedDatingCandidates(): DatingCandidate[] {
  return [];
}
