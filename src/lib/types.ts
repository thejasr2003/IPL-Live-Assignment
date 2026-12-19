/**
 * JSON shapes exchanged between the server and the browser (REST and WebSocket).
 * Database documents are converted to these before they leave the server.
 */
import type { FollowableField, TrackedField } from './fields';

export interface TeamDTO {
  id: string;
  name: string;
  short: string;
  captain: string;
  headCoach: string;
  homeGround: string;
  titles: number;
  wins: number;
  losses: number;
  points: number;
}

export interface SubscriptionDTO {
  teamId: string;
  /** Empty = follow every field ("Everything"). */
  fields: FollowableField[];
}

export interface UserDTO {
  id: string;
  username: string;
  role: 'user' | 'admin';
  subscriptions: SubscriptionDTO[];
}

export interface FieldChange {
  field: TrackedField;
  value: string | number | null;
}

export interface NotificationDTO {
  id: string;
  teamId: string;
  teamShort: string;
  teamName: string;
  changes: FieldChange[];
  read: boolean;
  createdAt: string;
}

export interface BatterDTO {
  name: string;
  runs: number;
  balls: number;
  onStrike: boolean;
}

export interface BowlerDTO {
  name: string;
  /** Overs bowled, cricket notation, e.g. "3.5". */
  overs: string;
  runs: number;
  wickets: number;
}

export interface TeamRef {
  short: string;
  name: string;
}

/** One live-score message on /ws/score — everything requirement 9 asks for. */
export interface ScoreDTO {
  matchId: string;
  status: 'live' | 'innings_break' | 'completed';
  battingTeam: TeamRef;
  bowlingTeam: TeamRef;
  runs: number;
  wickets: number;
  /** Overs bowled, cricket notation, e.g. "15.3". */
  overs: string;
  totalOvers: number;
  runRate: number;
  batters: BatterDTO[];
  bowler: BowlerDTO;
  /** Balls in the current over, e.g. ["1","4","W","•"]. */
  thisOver: string[];
  lastBall: string | null;
  updatedAt: string;
}

/** Messages the server sends on /ws/notifications. */
export type NotificationSocketMessage =
  | { type: 'hello'; userId: string }
  | { type: 'notification'; notification: NotificationDTO }
  | { type: 'team.updated'; team: TeamDTO }
  | { type: 'session.expired' };

/** Messages the server sends on /ws/score. */
export type ScoreSocketMessage = { type: 'score'; score: ScoreDTO } | { type: 'score.none' };
