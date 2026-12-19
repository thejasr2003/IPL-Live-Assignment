'use client';
/** Live scorecard fed by /ws/score (requirement 9). */
import { ballRuns } from '@/lib/format';
import { economy, strikeRate } from '@/lib/cricket';
import type { ScoreDTO } from '@/lib/types';
import type { SocketStatus } from '@/hooks/useSocket';

function ballStyle(label: string): string {
  if (label === 'W') return 'bg-live text-white';
  if (label === '4' || label === '6') return 'bg-brand text-white';
  if (label === 'Wd' || label.startsWith('Nb')) return 'bg-amber-100 text-amber-800';
  return 'bg-canvas text-ink';
}

const isLegal = (b: string) => b !== 'Wd' && !b.startsWith('Nb');

export function Scorecard({ score, status }: { score: ScoreDTO | null; status: SocketStatus }) {
  const live = status === 'open';
  const feed = (
    <span className={`flex items-center gap-1.5 text-xs ${live ? 'text-emerald-400' : 'text-amber-300'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-emerald-400' : 'animate-pulse bg-amber-300'}`} />
      {live ? 'Feed live' : 'Reconnecting'}
    </span>
  );

  if (!score) {
    return (
      <section className="overflow-hidden rounded-xl bg-night p-6 text-white">
        <div className="flex items-center justify-between">
          <p className="text-sm text-white/70">No match in progress</p>
          {feed}
        </div>
        <p className="mt-3 text-sm text-white/50">
          Start the simulator with <code className="rounded bg-white/10 px-1.5 py-0.5">npm run simulate</code> and
          the score appears here ball by ball.
        </p>
      </section>
    );
  }

  const [oversDone, ballsInOver] = score.overs.split('.').map(Number);
  const legalBalls = oversDone * 6 + ballsInOver;
  const overComplete = score.thisOver.filter(isLegal).length === 6;
  const overNumber = overComplete ? oversDone : oversDone + 1;
  const overRuns = score.thisOver.reduce((sum, b) => sum + ballRuns(b), 0);
  const progress = Math.min(100, (legalBalls / (score.totalOvers * 6)) * 100);
  const [bowlerOvers, bowlerBalls] = score.bowler.overs.split('.').map(Number);

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-white" aria-live="polite">
      <div className="bg-night px-5 pt-4 pb-0 text-white sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-black tracking-wide ${score.status === 'live' ? 'bg-live' : 'bg-white/20'}`}
          >
            {score.status === 'live' ? '● LIVE' : score.status === 'completed' ? 'INNINGS END' : 'BREAK'}
          </span>
          <span className="text-xs text-white/70">
            {score.battingTeam.name} v {score.bowlingTeam.name}
          </span>
          <span className="ml-auto">{feed}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4 pb-4">
          <p className="flex items-baseline gap-3">
            <span className="text-sm font-bold text-white/70">{score.battingTeam.short}</span>
            <span className="text-5xl font-black tabular-nums">
              {score.runs}/{score.wickets}
            </span>
          </p>
          <div className="flex items-end gap-6 text-right">
            <div>
              <p className="text-[10px] tracking-wider text-white/50">OVERS</p>
              <p className="text-2xl font-black tabular-nums">
                {score.overs}
                <span className="text-base font-normal text-white/50"> / {score.totalOvers}</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] tracking-wider text-white/50">RUN RATE</p>
              <p className="text-2xl font-black tabular-nums">{score.runRate.toFixed(2)}</p>
            </div>
          </div>
        </div>
        <div className="-mx-6 h-1 bg-white/10" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-brand transition-[width] duration-700" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="grid gap-5 p-5 sm:p-6 md:grid-cols-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[10px] tracking-wider text-muted">
              <th className="pb-2 text-left font-normal">BATTER</th>
              <th className="w-10 pb-2 text-right font-normal">R</th>
              <th className="w-10 pb-2 text-right font-normal">B</th>
              <th className="w-14 pb-2 text-right font-normal">SR</th>
            </tr>
          </thead>
          <tbody>
            {score.batters.map((b) => (
              <tr key={b.name}>
                <td className="py-1 font-bold">
                  {b.name}
                  {b.onStrike && <span className="text-brand" title="On strike">*</span>}
                </td>
                <td className="py-1 text-right font-black tabular-nums">{b.runs}</td>
                <td className="py-1 text-right text-muted tabular-nums">{b.balls}</td>
                <td className="py-1 text-right text-muted tabular-nums">{strikeRate(b.runs, b.balls).toFixed(1)}</td>
              </tr>
            ))}
            <tr className="text-[10px] tracking-wider text-muted">
              <td className="pt-3 pb-1">BOWLER</td>
              <td className="pt-3 pb-1 text-right">O</td>
              <td className="pt-3 pb-1 text-right">R-W</td>
              <td className="pt-3 pb-1 text-right">ECON</td>
            </tr>
            <tr>
              <td className="py-1 font-bold">{score.bowler.name}</td>
              <td className="py-1 text-right text-muted tabular-nums">{score.bowler.overs}</td>
              <td className="py-1 text-right font-black tabular-nums">
                {score.bowler.runs}-{score.bowler.wickets}
              </td>
              <td className="py-1 text-right text-muted tabular-nums">
                {economy(score.bowler.runs, bowlerOvers * 6 + bowlerBalls).toFixed(1)}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="md:border-l md:border-line md:pl-5">
          <div className="flex items-center justify-between text-[10px] tracking-wider text-muted">
            <span>THIS OVER · {overNumber}</span>
            <span className="text-sm font-bold tracking-normal text-ink">{overRuns} runs</span>
          </div>
          <ol className="mt-3 flex flex-wrap gap-2" aria-label="Balls in the current over">
            {score.thisOver.length === 0 && <li className="text-sm text-muted">New over — waiting for the first ball</li>}
            {score.thisOver.map((ball, i) => (
              <li
                key={`${overNumber}-${i}`}
                className={`slide-in flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-sm font-bold ${ballStyle(ball)} ${
                  i === score.thisOver.length - 1 ? 'ring-2 ring-brand ring-offset-2' : ''
                }`}
              >
                {ball}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
