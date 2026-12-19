/**
 * Pure T20 scoring rules used by the match simulator: overs notation, strike rotation,
 * wickets, extras and end-of-over handling. Kept free of I/O so it is unit-tested.
 */

export interface BatterState {
  name: string;
  runs: number;
  balls: number;
}

export interface BowlerState {
  name: string;
  /** Legal balls bowled. */
  balls: number;
  runs: number;
  wickets: number;
}

export interface InningsState {
  runs: number;
  wickets: number;
  /** Legal balls bowled in the innings. */
  balls: number;
  totalOvers: number;
  /** Batting order; index into it with striker / nonStriker / nextBatter. */
  battingOrder: string[];
  batters: Record<string, BatterState>;
  striker: string;
  nonStriker: string;
  nextBatter: number;
  bowlers: string[];
  bowlerStats: Record<string, BowlerState>;
  bowler: string;
  thisOver: string[];
  lastBall: string | null;
}

/** Outcome of one delivery. Wides and no-balls are not legal balls. */
export type BallOutcome =
  | { kind: 'runs'; runs: 0 | 1 | 2 | 3 | 4 | 6 }
  | { kind: 'wicket' }
  | { kind: 'wide' }
  | { kind: 'noball'; runs: 0 | 1 | 2 | 4 | 6 };

/** 77 legal balls → "12.5". */
export function oversString(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

export function runRate(runs: number, balls: number): number {
  if (balls === 0) return 0;
  return Math.round((runs / balls) * 6 * 100) / 100;
}

export function strikeRate(runs: number, balls: number): number {
  if (balls === 0) return 0;
  return Math.round((runs / balls) * 100 * 10) / 10;
}

export function economy(runs: number, balls: number): number {
  if (balls === 0) return 0;
  return Math.round((runs / balls) * 6 * 10) / 10;
}

export function isInningsOver(s: InningsState): boolean {
  return s.wickets >= 10 || s.balls >= s.totalOvers * 6;
}

export function newInnings(battingOrder: string[], bowlers: string[], totalOvers = 20): InningsState {
  const batters: Record<string, BatterState> = {};
  for (const name of battingOrder) batters[name] = { name, runs: 0, balls: 0 };
  const bowlerStats: Record<string, BowlerState> = {};
  for (const name of bowlers) bowlerStats[name] = { name, balls: 0, runs: 0, wickets: 0 };
  return {
    runs: 0,
    wickets: 0,
    balls: 0,
    totalOvers,
    battingOrder,
    batters,
    striker: battingOrder[0],
    nonStriker: battingOrder[1],
    nextBatter: 2,
    bowlers,
    bowlerStats,
    bowler: bowlers[0],
    thisOver: [],
    lastBall: null,
  };
}

/** Picks the next bowler: anyone who did not bowl the previous over and has overs left (max 4). */
export function nextBowler(s: InningsState): string {
  const maxBalls = Math.ceil(s.totalOvers / 5) * 6;
  const options = s.bowlers.filter((b) => b !== s.bowler && s.bowlerStats[b].balls < maxBalls);
  const pool = options.length > 0 ? options : s.bowlers.filter((b) => b !== s.bowler);
  return pool[(Math.floor(s.balls / 6) * 7) % pool.length];
}

/**
 * Applies one delivery and returns the new state (the input is not mutated).
 * Rules: odd runs swap strike; a wicket brings the next batter in on strike;
 * at the end of each over strike swaps, a new bowler comes on and `thisOver` resets.
 */
export function applyBall(prev: InningsState, outcome: BallOutcome): InningsState {
  const s: InningsState = structuredClone(prev);
  if (isInningsOver(s)) return s;

  // A new over starts with an empty ball list — reset it lazily on the first ball, so the
  // final ball of the previous over stays visible until the next delivery.
  if (s.balls > 0 && s.balls % 6 === 0 && s.thisOver.length > 0 && legalBallsIn(s.thisOver) === 6) {
    s.thisOver = [];
  }

  const striker = s.batters[s.striker];
  const bowler = s.bowlerStats[s.bowler];
  let label: string;
  let legal = true;
  let swap = false;

  switch (outcome.kind) {
    case 'runs':
      s.runs += outcome.runs;
      striker.runs += outcome.runs;
      striker.balls += 1;
      bowler.runs += outcome.runs;
      label = outcome.runs === 0 ? '•' : String(outcome.runs);
      swap = outcome.runs % 2 === 1;
      break;
    case 'wicket':
      s.wickets += 1;
      striker.balls += 1;
      bowler.wickets += 1;
      label = 'W';
      break;
    case 'wide':
      s.runs += 1;
      bowler.runs += 1;
      legal = false;
      label = 'Wd';
      break;
    case 'noball':
      s.runs += 1 + outcome.runs;
      striker.runs += outcome.runs;
      striker.balls += 1; // a no-ball counts as a ball faced, but not a legal ball bowled
      bowler.runs += 1 + outcome.runs;
      legal = false;
      label = outcome.runs === 0 ? 'Nb' : `Nb+${outcome.runs}`;
      swap = outcome.runs % 2 === 1;
      break;
  }

  if (legal) {
    s.balls += 1;
    bowler.balls += 1;
  }
  s.thisOver.push(label);
  s.lastBall = label;

  if (outcome.kind === 'wicket' && s.wickets < 10) {
    s.striker = s.battingOrder[s.nextBatter];
    s.nextBatter += 1;
  }
  if (swap) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];

  const overComplete = legal && s.balls % 6 === 0;
  if (overComplete && !isInningsOver(s)) {
    [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
    s.bowler = nextBowler(s);
  }
  return s;
}

function legalBallsIn(balls: string[]): number {
  return balls.filter((b) => b !== 'Wd' && !b.startsWith('Nb')).length;
}

/** Weighted random outcome resembling T20 scoring (roughly 8–9 runs an over). */
export function randomOutcome(rand: () => number = Math.random): BallOutcome {
  const r = rand();
  if (r < 0.3) return { kind: 'runs', runs: 0 };
  if (r < 0.62) return { kind: 'runs', runs: 1 };
  if (r < 0.72) return { kind: 'runs', runs: 2 };
  if (r < 0.74) return { kind: 'runs', runs: 3 };
  if (r < 0.86) return { kind: 'runs', runs: 4 };
  if (r < 0.92) return { kind: 'runs', runs: 6 };
  if (r < 0.965) return { kind: 'wicket' };
  if (r < 0.99) return { kind: 'wide' };
  return { kind: 'noball', runs: 0 };
}
