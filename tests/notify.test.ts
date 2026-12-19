import { describe, expect, it } from 'vitest';
import { changesForSubscriber, extractChanges, notificationTitle } from '@/lib/notify';

describe('extractChanges', () => {
  it('lists every tracked field of an update with its new value, in a stable order', () => {
    const changes = extractChanges({
      operationType: 'update',
      updateDescription: { updatedFields: { points: 20, wins: 10, losses: 5, updatedAt: new Date() } },
    });
    expect(changes).toEqual([
      { field: 'wins', value: 10 },
      { field: 'losses', value: 5 },
      { field: 'points', value: 20 },
    ]);
  });

  it('ignores untracked fields such as updatedAt', () => {
    expect(extractChanges({ operationType: 'update', updateDescription: { updatedFields: { updatedAt: new Date() } } })).toEqual([]);
  });

  it('reports a removed tracked field with value null', () => {
    expect(
      extractChanges({ operationType: 'update', updateDescription: { updatedFields: {}, removedFields: ['headCoach'] } }),
    ).toEqual([{ field: 'headCoach', value: null }]);
  });

  it('diffs a replace against its pre-image', () => {
    const before = { name: 'X', short: 'X', captain: 'A', headCoach: 'C', homeGround: 'G', titles: 1, wins: 2, losses: 3, points: 4 };
    const after = { ...before, captain: 'B', titles: 2 };
    expect(extractChanges({ operationType: 'replace', fullDocument: after, fullDocumentBeforeChange: before })).toEqual([
      { field: 'captain', value: 'B' },
      { field: 'titles', value: 2 },
    ]);
  });

  it('reports nothing for a replace without a pre-image, or for inserts and deletes', () => {
    expect(extractChanges({ operationType: 'replace', fullDocument: { captain: 'B' } })).toEqual([]);
    expect(extractChanges({ operationType: 'insert', fullDocument: { captain: 'B' } })).toEqual([]);
    expect(extractChanges({ operationType: 'delete' })).toEqual([]);
  });
});

describe('changesForSubscriber (field-level subscriptions)', () => {
  const changes = [
    { field: 'captain' as const, value: 'MS Dhoni' },
    { field: 'wins' as const, value: 10 },
  ];

  it('an empty field list means Everything', () => {
    expect(changesForSubscriber(changes, [])).toEqual(changes);
  });

  it('keeps only followed fields', () => {
    expect(changesForSubscriber(changes, ['captain'])).toEqual([{ field: 'captain', value: 'MS Dhoni' }]);
  });

  it('returns nothing when none of the changed fields are followed', () => {
    expect(changesForSubscriber([{ field: 'wins', value: 10 }], ['captain'])).toEqual([]);
  });
});

describe('notificationTitle', () => {
  it('names the field for a single change', () => {
    expect(notificationTitle([{ field: 'headCoach', value: 'Shane Bond' }])).toBe('Head coach updated');
  });
  it('groups several changes', () => {
    expect(
      notificationTitle([
        { field: 'wins', value: 10 },
        { field: 'losses', value: 5 },
        { field: 'points', value: 20 },
      ]),
    ).toBe('3 fields updated');
  });
});
