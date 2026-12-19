/** Teams the user does not follow yet, with a Follow button. */
import { plural } from '@/lib/format';
import type { TeamDTO } from '@/lib/types';
import { TeamBadge } from './TeamBadge';

export function DiscoverTeams({
  teams,
  busy,
  onFollow,
}: {
  teams: TeamDTO[];
  busy: Set<string>;
  onFollow: (teamId: string) => void;
}) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-black">Discover teams</h2>
      {teams.length === 0 ? (
        <p className="rounded-xl border border-line bg-white p-5 text-sm text-muted">You follow every team. Nice.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {teams.map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-xl border border-line bg-white p-3">
              <TeamBadge short={t.short} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-tight font-black">{t.name}</p>
                <p className="mt-0.5 text-[11px] leading-tight text-muted">
                  {plural(t.titles, 'title')} · {t.captain}
                </p>
              </div>
              <button
                onClick={() => onFollow(t.id)}
                disabled={busy.has(t.id)}
                className="rounded-lg bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/15 disabled:opacity-60"
              >
                {busy.has(t.id) ? '…' : 'Follow'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
