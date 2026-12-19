'use client';
/** A followed team: stats, details, unfollow and the field-level "Notify me about" chips. */
import { FIELD_LABELS, type FollowableField, type TrackedField } from '@/lib/fields';
import { plural } from '@/lib/format';
import type { TeamDTO } from '@/lib/types';
import { FieldChips } from './FieldChips';
import { TeamBadge } from './TeamBadge';

export interface Flash {
  key: number;
  fields: TrackedField[];
}

function followSummary(fields: FollowableField[]): string {
  if (fields.length === 0) return 'All updates';
  if (fields.length === 1) return `${FIELD_LABELS[fields[0]]} only`;
  return `${fields.length} fields`;
}

export function TeamCard({
  team,
  fields,
  notificationCount,
  flash,
  busy,
  onUnfollow,
  onFieldsChange,
}: {
  team: TeamDTO;
  fields: FollowableField[];
  notificationCount: number;
  flash?: Flash;
  busy: boolean;
  onUnfollow: () => void;
  onFieldsChange: (fields: FollowableField[]) => void;
}) {
  // Re-keying the changed values restarts their highlight animation on every update.
  const hl = (f: TrackedField) => (flash?.fields.includes(f) ? 'flash-value' : '');
  const k = (f: TrackedField) => (flash?.fields.includes(f) ? `${f}-${flash.key}` : f);

  return (
    <article key={flash?.key} className={`min-w-0 rounded-xl border border-line bg-white p-4 ${flash ? 'flash-card' : ''}`}>
      <div className="flex items-center gap-3">
        <TeamBadge short={team.short} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-black">{team.name}</h3>
          <p className="text-xs text-muted">
            {followSummary(fields)} · {plural(notificationCount, 'notification')}
          </p>
        </div>
        <button
          onClick={onUnfollow}
          disabled={busy}
          className="rounded-lg px-3 py-1.5 text-xs font-bold text-ink/80 hover:bg-canvas disabled:opacity-60"
        >
          {busy ? '…' : 'Unfollow'}
        </button>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2">
        {[
          { label: 'TITLES', value: team.titles, f: ['titles'] as TrackedField[] },
          { label: 'RECORD', value: `${team.wins}–${team.losses}`, f: ['wins', 'losses'] as TrackedField[] },
          { label: 'POINTS', value: team.points, f: ['points'] as TrackedField[] },
        ].map((s) => {
          const changed = s.f.some((f) => flash?.fields.includes(f));
          return (
            <div key={s.label} className="rounded-lg bg-canvas px-3 py-2">
              <dt className="text-[10px] tracking-wider text-muted">{s.label}</dt>
              <dd key={changed ? `${s.label}-${flash?.key}` : s.label} className={`text-xl font-black tabular-nums ${changed ? 'flash-value' : ''}`}>
                {s.value}
              </dd>
            </div>
          );
        })}
      </dl>

      <dl className="mt-3 space-y-1.5 text-sm">
        {(['captain', 'headCoach', 'homeGround'] as const).map((f) => (
          <div key={f} className="flex items-center justify-between gap-3">
            <dt className="flex shrink-0 items-center gap-1.5 text-muted">
              <span className="h-1 w-1 rounded-full bg-muted" />
              {FIELD_LABELS[f]}
            </dt>
            <dd key={k(f)} className={`min-w-0 truncate text-right font-bold ${hl(f)}`} title={String(team[f])}>
              {team[f]}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 border-t border-line pt-3">
        <p className="mb-2 text-xs font-bold">Notify me about</p>
        <FieldChips fields={fields} disabled={busy} onChange={onFieldsChange} />
      </div>
    </article>
  );
}
