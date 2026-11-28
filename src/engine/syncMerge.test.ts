import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { gradeNodeWithFsrs } from './progressStore';
import { mergeProgressMaps } from './syncMerge';
import type { ProgressMap } from '../types/opening';

describe('syncMerge mergeProgressMaps', () => {
  it('merges disjoint nodes from local and remote maps cleanly', () => {
    const t1 = new Date('2026-11-28T10:00:00.000Z');
    const localMap = gradeNodeWithFsrs({}, 'node-a', Rating.Good, 4200, t1).nextProgress;
    const remoteMap = gradeNodeWithFsrs({}, 'node-b', Rating.Easy, 2100, t1).nextProgress;

    const merged = mergeProgressMaps(localMap, remoteMap);
    expect(Object.keys(merged).sort()).toEqual(['node-a', 'node-b']);
    expect(merged['node-a']?.attempts).toBe(1);
    expect(merged['node-b']?.attempts).toBe(1);
  });

  it('keeps the record with newer lastReviewedAt and tie-breaks by higher attempts', () => {
    const older = new Date('2026-11-28T10:00:00.000Z');
    const newer = new Date('2026-11-28T12:00:00.000Z');

    const localOld = gradeNodeWithFsrs({}, 'node-x', Rating.Again, 9000, older).nextProgress;
    const remoteNew = gradeNodeWithFsrs({}, 'node-x', Rating.Easy, 2000, newer).nextProgress;

    const merged1 = mergeProgressMaps(localOld, remoteNew);
    expect(merged1['node-x']?.lastReviewedAt).toBe(newer.toISOString());
    expect(merged1['node-x']?.avgLatencyMs).toBe(2000);

    // Same timestamp -> tie-break by higher attempts
    let localTwoAttempts: ProgressMap = gradeNodeWithFsrs(
      {},
      'node-y',
      Rating.Good,
      5000,
      older
    ).nextProgress;
    localTwoAttempts = gradeNodeWithFsrs(
      localTwoAttempts,
      'node-y',
      Rating.Easy,
      2500,
      newer
    ).nextProgress;

    const remoteOneAttempt = gradeNodeWithFsrs(
      {},
      'node-y',
      Rating.Hard,
      14000,
      newer
    ).nextProgress;

    const merged2 = mergeProgressMaps(localTwoAttempts, remoteOneAttempt);
    expect(merged2['node-y']?.attempts).toBe(2);
  });

  it('handles empty guest state without mutating remote data', () => {
    const t = new Date('2026-11-28T10:00:00.000Z');
    const remote = gradeNodeWithFsrs({}, 'node-r', Rating.Good, 4500, t).nextProgress;
    expect(mergeProgressMaps({}, remote)).toEqual(remote);
    expect(mergeProgressMaps(remote, {})).toEqual(remote);
  });
});
