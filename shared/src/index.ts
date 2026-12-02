// Types and constants shared by server/ and client/. Both import from "@bithub/shared".

export const ROLES = ['student', 'teacher', 'alumni', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['pending', 'active', 'rejected'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

// Audience tag on a thread: who may read it and answer it.
export const AUDIENCE_TAGS = ['all', 'students', 'teachers'] as const;
export type AudienceTag = (typeof AUDIENCE_TAGS)[number];

export const VOTE_TARGETS = ['thread', 'answer'] as const;
export type VoteTarget = (typeof VOTE_TARGETS)[number];
export type VoteValue = 1 | -1;

// What moderation tells a posting route to do (Part A returns it, Part B acts on it).
export type ModerationAction = 'allow' | 'block' | 'timeout' | 'restrict';

export const LIMITS = {
  threadTitleMax: 150,
  threadBodyMax: 5000,
  answerBodyMax: 5000,
  pageSize: 20,
} as const;

// The only user fields any non-admin response may contain.
export interface PublicUser {
  id: string;
  displayName: string;
  role: Role;
}

export interface ThreadSummary {
  id: string;
  title: string;
  tag: AudienceTag;
  score: number;
  answerCount: number;
  author: PublicUser;
  createdAt: string;
}

export interface ThreadDetail extends ThreadSummary {
  body: string;
  myVote: VoteValue | 0;
}

export interface AnswerView {
  id: string;
  body: string;
  score: number;
  author: PublicUser;
  createdAt: string;
  myVote: VoteValue | 0;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ApiError {
  error: string;
  details?: unknown;
}

// Part A: identity, admin and safety.
export * from './auth';
