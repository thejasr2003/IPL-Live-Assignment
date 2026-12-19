/** Wins vs losses for each followed team. */
import type { TeamDTO } from '@/lib/types';

export function SeasonRecord({ teams }: { teams: TeamDTO[] }) {
  return (
    <section className="rounded-xl border border-line bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-black">Season record</h2>
        <p className="flex items-center gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-win" />Won</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-line" />Lost</span>
        </p>
      </div>
      {teams.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Follow a team to see its season here.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {teams.map((t) => {
            const played = t.wins + t.losses;
            const pct = played === 0 ? 0 : (t.wins / played) * 100;
            return (
              <li key={t.id} className="flex items-center gap-3 text-sm">
                <span className="w-10 font-black">{t.short}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full bg-win transition-all duration-500" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-28 text-right text-xs text-muted tabular-nums">
                  {t.wins}W {t.losses}L · <b className="text-ink">{t.points} pts</b>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
