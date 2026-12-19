/** IPL titles per team; teams you follow in blue. */
import type { TeamDTO } from '@/lib/types';

export function TitlesChart({ teams, following }: { teams: TeamDTO[]; following: Set<string> }) {
  const sorted = [...teams].sort((a, b) => b.titles - a.titles || a.short.localeCompare(b.short));
  const max = Math.max(1, ...sorted.map((t) => t.titles));
  return (
    <section className="rounded-xl border border-line bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-black">IPL titles</h2>
        <p className="flex items-center gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-brand" />Following</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-line" />Other</span>
        </p>
      </div>
      <div className="mt-4 flex h-40 items-end gap-1.5" role="img" aria-label="Bar chart of IPL titles per team">
        {sorted.map((t) => {
          const on = following.has(t.id);
          return (
            <div key={t.id} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-xs font-black tabular-nums">{t.titles}</span>
              <div
                className={`w-full rounded-t transition-all duration-500 ${on ? 'bg-brand' : 'bg-line'}`}
                style={{ height: `${Math.max(4, (t.titles / max) * 100)}%` }}
              />
              <span className={`text-[10px] ${on ? 'font-bold text-brand' : 'text-muted'}`}>{t.short}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
