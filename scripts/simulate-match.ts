/**
 * Live match simulator — the score source for requirement 9. Bowls one ball every
 * SIM_INTERVAL_MS and writes the whole match state to the `matches` collection; the
 * server's change stream pushes each write to /ws/score.
 *
 *   npm run simulate                         RCB v CSK, resumes a match already in progress
 *   npm run simulate -- --batting MI --bowling GT --fresh
 *   npm run simulate -- --dry                print to the console, no database
 */
import 'dotenv/config';
import { applyBall, isInningsOver, newInnings, oversString, randomOutcome, runRate, type InningsState } from '@/lib/cricket';
import { connectDb, disconnectDb } from '@/lib/db';
import { LIVE_MATCH_ID, Match, type MatchDoc } from '@/models/Match';
import { Team } from '@/models/Team';
import type { TeamRef } from '@/lib/types';
import { rosterFor } from './data/rosters';
import { TEAMS } from './data/teams';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const dry = process.argv.includes('--dry');
const fresh = process.argv.includes('--fresh');
const interval = Number(arg('interval') ?? process.env.SIM_INTERVAL_MS ?? 2500);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function teamRef(short: string): Promise<TeamRef> {
  const code = short.toUpperCase();
  const team = dry ? TEAMS.find((t) => t.short === code) : await Team.findOne({ short: code }).lean();
  if (!team) throw new Error(`Unknown team "${short}". Use one of: ${TEAMS.map((t) => t.short).join(', ')}`);
  return { short: team.short, name: team.name };
}

function startInnings(batting: TeamRef, bowling: TeamRef): MatchDoc {
  return {
    _id: LIVE_MATCH_ID,
    status: 'live',
    battingTeam: batting,
    bowlingTeam: bowling,
    innings: newInnings(rosterFor(batting.short).battingOrder, rosterFor(bowling.short).bowlers, 20),
    updatedAt: new Date(),
  };
}

async function save(match: MatchDoc) {
  match.updatedAt = new Date();
  if (!dry) await Match.replaceOne({ _id: LIVE_MATCH_ID }, match, { upsert: true });
}

function describe(m: MatchDoc): string {
  const s: InningsState = m.innings;
  const bat = (n: string) => `${n}${n === s.striker ? '*' : ''} ${s.batters[n].runs}(${s.batters[n].balls})`;
  const b = s.bowlerStats[s.bowler];
  return (
    `${oversString(s.balls).padStart(4)}  ${m.battingTeam.short} ${s.runs}/${s.wickets}  RR ${runRate(s.runs, s.balls).toFixed(2)}  ` +
    `| ${bat(s.striker)}, ${bat(s.nonStriker)} | ${b.name} ${oversString(b.balls)}-${b.runs}-${b.wickets} | this over: ${s.thisOver.join(' ')}`
  );
}

async function main() {
  if (!dry) await connectDb();
  const batting = await teamRef(arg('batting') ?? 'RCB');
  const bowling = await teamRef(arg('bowling') ?? 'CSK');

  let match: MatchDoc = startInnings(batting, bowling);
  if (!dry && !fresh) {
    const existing = await Match.findById(LIVE_MATCH_ID).lean<MatchDoc>();
    if (existing?.status === 'live' && existing.battingTeam.short === batting.short && existing.bowlingTeam.short === bowling.short) {
      match = existing;
      console.log('[sim] resuming the match in progress');
    }
  }
  await save(match);
  console.log(`[sim] ${match.battingTeam.name} v ${match.bowlingTeam.name}, a ball every ${interval} ms${dry ? ' (dry run)' : ''}. Ctrl+C to stop.`);

  let stopping = false;
  process.on('SIGINT', () => (stopping = true));
  process.on('SIGTERM', () => (stopping = true));

  while (!stopping) {
    await sleep(interval);
    if (stopping) break;
    match.innings = applyBall(match.innings, randomOutcome());
    if (isInningsOver(match.innings)) {
      match.status = 'completed';
      await save(match);
      console.log(describe(match));
      console.log(`[sim] innings complete: ${match.battingTeam.short} ${match.innings.runs}/${match.innings.wickets}. Next innings in 10 s.`);
      await sleep(10_000);
      match = startInnings(match.bowlingTeam, match.battingTeam); // swap sides
      await save(match);
      continue;
    }
    await save(match);
    console.log(describe(match));
  }
  console.log('[sim] stopped');
}

main()
  .catch((err) => {
    console.error('[sim] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => (dry ? undefined : disconnectDb()));
