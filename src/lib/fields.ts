/**
 * The team fields the app tracks, their display labels, and which of them a user can
 * follow individually (the "Notify me about" chips). Shared by server and client.
 */

export const TRACKED_FIELDS = [
  'name',
  'short',
  'captain',
  'headCoach',
  'homeGround',
  'titles',
  'wins',
  'losses',
  'points',
] as const;

export type TrackedField = (typeof TRACKED_FIELDS)[number];

/** Fields a user can follow one by one. An empty selection means "Everything". */
export const FOLLOWABLE_FIELDS = [
  'captain',
  'headCoach',
  'homeGround',
  'titles',
  'wins',
  'losses',
  'points',
] as const;

export type FollowableField = (typeof FOLLOWABLE_FIELDS)[number];

export const FIELD_LABELS: Record<TrackedField, string> = {
  name: 'Name',
  short: 'Short name',
  captain: 'Captain',
  headCoach: 'Head coach',
  homeGround: 'Home ground',
  titles: 'Titles',
  wins: 'Wins',
  losses: 'Losses',
  points: 'Points',
};

export function isTrackedField(key: string): key is TrackedField {
  return (TRACKED_FIELDS as readonly string[]).includes(key);
}
