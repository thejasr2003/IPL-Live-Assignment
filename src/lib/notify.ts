/**
 * Pure notification logic used by the team change-stream watcher:
 *  1. turn a change-stream event into the list of tracked fields that changed, and
 *  2. decide, per subscriber, which of those changes they should hear about.
 * No database access here, so every rule is unit-tested in tests/notify.test.ts.
 */
import { FIELD_LABELS, isTrackedField, type TrackedField } from './fields';
import type { FieldChange } from './types';

/** The parts of a MongoDB change-stream event this module reads. */
export interface TeamChangeEvent {
  operationType: string;
  updateDescription?: {
    updatedFields?: Record<string, unknown>;
    removedFields?: string[];
  };
  fullDocument?: Record<string, unknown> | null;
  fullDocumentBeforeChange?: Record<string, unknown> | null;
}

function toValue(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  return String(v);
}

/**
 * Lists every tracked field an event changed, with its new value, in a stable order.
 * - update: read `updatedFields` / `removedFields` (a removed field's new value is null).
 * - replace: diff the pre-image against the new document; without a pre-image we
 *   cannot tell what changed, so we report nothing rather than guess.
 * - anything else (insert, delete, ...): no field-level change to report.
 */
export function extractChanges(event: TeamChangeEvent): FieldChange[] {
  const changed = new Map<TrackedField, FieldChange['value']>();

  if (event.operationType === 'update' && event.updateDescription) {
    const { updatedFields = {}, removedFields = [] } = event.updateDescription;
    for (const [key, value] of Object.entries(updatedFields)) {
      if (isTrackedField(key)) changed.set(key, toValue(value));
    }
    for (const key of removedFields) {
      if (isTrackedField(key)) changed.set(key, null);
    }
  } else if (event.operationType === 'replace' && event.fullDocument && event.fullDocumentBeforeChange) {
    const before = event.fullDocumentBeforeChange;
    const after = event.fullDocument;
    for (const key of Object.keys(FIELD_LABELS) as TrackedField[]) {
      if (toValue(before[key]) !== toValue(after[key])) changed.set(key, toValue(after[key]));
    }
  }

  // Stable order (the order of TRACKED_FIELDS) so grouped notifications read consistently.
  return (Object.keys(FIELD_LABELS) as TrackedField[])
    .filter((f) => changed.has(f))
    .map((field) => ({ field, value: changed.get(field)! }));
}

/**
 * Filters changes down to what one subscriber follows.
 * An empty `followedFields` means "Everything".
 */
export function changesForSubscriber(changes: FieldChange[], followedFields: readonly string[]): FieldChange[] {
  if (followedFields.length === 0) return changes;
  return changes.filter((c) => followedFields.includes(c.field));
}

/** Title shown on a notification card: "Captain updated" or "3 fields updated". */
export function notificationTitle(changes: FieldChange[]): string {
  if (changes.length === 1) return `${FIELD_LABELS[changes[0].field]} updated`;
  return `${changes.length} fields updated`;
}
