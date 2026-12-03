import type { Role, UserStatus } from './constants.js';

/** The only user fields any non-admin ever sees. */
export interface PublicUser {
  id: string;
  displayName: string;
  role: Role;
  /**
   * Version of the profile picture (changes on every upload), or null/absent for none.
   * The image is at `/api/users/:id/avatar?v=<avatar>`.
   */
  avatar?: string | null;
}

/** GET /api/users/:id: a member's public profile. */
export interface ProfileView {
  user: PublicUser;
  joinedAt: string;
  bio: string | null;
  branch: string | null;
  /** Graduating year. */
  batch: number | null;
  skills: string[];
  questions: number;
  answers: number;
  /** Answers the askers marked as the one that solved their question. */
  acceptedAnswers: number;
  /** Sum of the votes on their questions and answers. */
  score: number;
  /** Their latest questions the viewer is allowed to see. */
  recent: { id: string; title: string; score: number; answerCount: number; createdAt: string }[];
  /** Their latest answers, on questions the viewer is allowed to see. */
  recentAnswers: {
    id: string;
    threadId: string;
    threadTitle: string;
    score: number;
    accepted: boolean;
    createdAt: string;
  }[];
}

/** GET /api/users/top: members whose answers helped most. */
export interface TopContributor {
  user: PublicUser;
  /** Votes received on their answers (in the period). */
  votes: number;
  answers: number;
  accepted: number;
}

/** The signed-in user's own view of themselves (still no PII). */
export interface MeUser extends PublicUser {
  status: UserStatus;
  /** ISO date; set while restricted from asking or answering. */
  restrictedUntil: string | null;
  /** ISO date; set during a short timeout. */
  timeoutUntil: string | null;
}

export interface AuthResponse {
  token: string;
  user: MeUser;
}

export interface RegisterResponse {
  user: MeUser;
  message: string;
}

/** Admin list row: moderation state, but no PII. */
export interface AdminUserSummary extends PublicUser {
  status: UserStatus;
  aiScore: number | null;
  strikes: number;
  restrictedUntil: string | null;
  timeoutUntil: string | null;
  hasIdCard: boolean;
  /** Set while banned. */
  banReason: string | null;
  createdAt: string;
}

/** Full record, only from GET /api/admin/users/:id/pii. */
export interface AdminUserPii extends AdminUserSummary {
  realName: string;
  usn: string | null;
  phone: string;
  email: string;
  rejectionReason: string | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export type ModerationAction = 'timeout' | 'restrict';

export interface WarningItem {
  id: string;
  userId: string;
  /** The author's public identity, or null if the account was deleted. */
  user: PublicUser | null;
  postSnippet: string;
  action: ModerationAction;
  strikesAfter: number;
  createdAt: string;
}

/** Result of recordOffence(): the post is always blocked; this says what happened to the user. */
export interface OffenceResult {
  blocked: true;
  action: ModerationAction;
  strikes: number;
  /** ISO date the timeout or restriction ends. */
  until: string;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'ACCOUNT_PENDING'
  | 'ACCOUNT_REJECTED'
  | 'ACCOUNT_BANNED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_RULE'
  | 'ID_CARD_INVALID'
  | 'AI_GENERATED_ID'
  | 'TIMEOUT'
  | 'RESTRICTED'
  | 'PROFANITY_BLOCKED'
  | 'RATE_LIMITED'
  | 'REGISTRATION_CLOSED'
  | 'INTERNAL';

export interface ApiError {
  error: { code: ApiErrorCode; message: string; details?: unknown };
}
