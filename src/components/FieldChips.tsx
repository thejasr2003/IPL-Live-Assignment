'use client';
/**
 * "Notify me about" chips (requirement 10). Rules:
 *  - Everything selected = follow all fields (stored as []).
 *  - Clicking a field while on Everything switches to just that field.
 *  - Deselecting the last field goes back to Everything.
 */
import { FIELD_LABELS, FOLLOWABLE_FIELDS, type FollowableField } from '@/lib/fields';

export function nextFields(current: FollowableField[], clicked: FollowableField | 'everything'): FollowableField[] {
  if (clicked === 'everything') return [];
  if (current.includes(clicked)) return current.filter((f) => f !== clicked);
  return FOLLOWABLE_FIELDS.filter((f) => f === clicked || current.includes(f));
}

export function FieldChips({
  fields,
  disabled,
  onChange,
}: {
  fields: FollowableField[];
  disabled?: boolean;
  onChange: (fields: FollowableField[]) => void;
}) {
  const everything = fields.length === 0;
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs transition disabled:opacity-60 ${
      active ? 'border-brand bg-brand font-bold text-white' : 'border-line bg-white text-ink/80 hover:border-brand/50'
    }`;

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Notify me about">
      <button type="button" disabled={disabled} aria-pressed={everything} className={chip(everything)} onClick={() => onChange(nextFields(fields, 'everything'))}>
        Everything
      </button>
      {FOLLOWABLE_FIELDS.map((f) => {
        const active = fields.includes(f);
        return (
          <button key={f} type="button" disabled={disabled} aria-pressed={active} className={chip(active)} onClick={() => onChange(nextFields(fields, f))}>
            {FIELD_LABELS[f]}
          </button>
        );
      })}
    </div>
  );
}
