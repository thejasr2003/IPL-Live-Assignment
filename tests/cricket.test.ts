import { describe, expect, it } from 'vitest';
import { applyBall, isInningsOver, newInnings, oversString, runRate, type BallOutcome, type InningsState } from '@/lib/cricket';

const batters = Array.from({ length: 11 }, (_, i) => `B${i + 1}`);
const bowlers = ['X', 'Y', 'Z', 'W', 'V'];
const play = (s: InningsState, ...balls: BallOutcome[]) => balls.reduce(applyBall, s);
const dot: BallOutcome = { kind: 'runs', runs: 0 };
const one: BallOutcome = { kind: 'runs', runs: 1 };
const four: BallOutcome = { kind: 'runs', runs: 4 };

describe('overs and rates', () => {
  it('formats legal balls as cricket overs', () => {
    expect(oversString(0)).toBe('0.0');
    expect(oversString(77)).toBe('12.5');
    expect(oversString(120)).toBe('20.0');
  });
  it('computes run rate per over', () => {
    expect(runRate(117, 77)).toBe(9.12);
    expect(runRate(0, 0)).toBe(0);
  });
});

describe('applyBall', () => {
  it('does not mutate its input', () => {
    const s = newInnings(batters, bowlers);
    applyBall(s, four);
    expect(s.runs).toBe(0);
  });

  it('scores runs to the striker and bowler and records the ball', () => {
    const s = play(newInnings(batters, bowlers), four);
    expect(s.runs).toBe(4);
    expect(s.batters.B1).toEqual({ name: 'B1', runs: 4, balls: 1 });
    expect(s.bowlerStats.X.runs).toBe(4);
    expect(s.thisOver).toEqual(['4']);
  });

  it('rotates strike on odd runs', () => {
    const s = play(newInnings(batters, bowlers), one);
    expect(s.striker).toBe('B2');
    expect(s.nonStriker).toBe('B1');
  });

  it('brings the next batter in on strike after a wicket', () => {
    const s = play(newInnings(batters, bowlers), { kind: 'wicket' });
    expect(s.wickets).toBe(1);
    expect(s.striker).toBe('B3');
    expect(s.thisOver).toEqual(['W']);
    expect(s.bowlerStats.X.wickets).toBe(1);
  });

  it('wides add a run but are not legal balls', () => {
    const s = play(newInnings(batters, bowlers), { kind: 'wide' });
    expect(s.runs).toBe(1);
    expect(s.balls).toBe(0);
    expect(s.thisOver).toEqual(['Wd']);
  });

  it('marks dot balls with •', () => {
    expect(play(newInnings(batters, bowlers), dot).thisOver).toEqual(['•']);
  });

  it('ends the over after six legal balls: strike swaps, bowler changes, the ball list resets on the next ball', () => {
    let s = play(newInnings(batters, bowlers), dot, dot, dot, dot, dot, dot);
    expect(oversString(s.balls)).toBe('1.0');
    expect(s.striker).toBe('B2');
    expect(s.bowler).not.toBe('X');
    expect(s.thisOver).toHaveLength(6); // the completed over stays visible until the next ball
    s = applyBall(s, four);
    expect(s.thisOver).toEqual(['4']);
  });

  it('never lets the same bowler bowl two overs in a row', () => {
    let s = newInnings(batters, bowlers);
    let previous = s.bowler;
    for (let over = 0; over < 19; over++) {
      s = play(s, dot, dot, dot, dot, dot, dot);
      expect(s.bowler).not.toBe(previous);
      previous = s.bowler;
    }
  });

  it('ends the innings at 20 overs or 10 wickets', () => {
    let s = newInnings(batters, bowlers);
    for (let i = 0; i < 120; i++) s = applyBall(s, dot);
    expect(isInningsOver(s)).toBe(true);
    expect(applyBall(s, four).runs).toBe(0);

    let w = newInnings(batters, bowlers);
    for (let i = 0; i < 10; i++) w = applyBall(w, { kind: 'wicket' });
    expect(w.wickets).toBe(10);
    expect(isInningsOver(w)).toBe(true);
  });
});
