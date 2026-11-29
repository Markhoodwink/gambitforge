import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import {
  QG_ALL_DECISION_IDS,
  QG_BRANCH_DECISION_IDS,
  QG_BRANCHES,
  QG_COLD_START_MAP,
} from '../data/queensGambitRepertoire';
import {
  createDefaultProfile,
  getDateKey,
  getRemainingNewToday,
  recordProfileActivity,
  setDailyNewLimit,
  unlockExtraNewToday,
} from './profileStore';
import { gradeNodeWithFsrs } from './progressStore';
import {
  buildChunkDrill,
  buildCramDryRunSession,
  buildSmartSessionQueue,
  buildTrainingSession,
  createSessionState,
  getScheduleSummary,
  resolveScopeNodeIds,
  submitSessionCardOutcome,
  type SessionCard,
} from './sessionQueue';
import type { ProgressMap } from '../types/opening';

function makeDummyCards(count: number): SessionCard[] {
  return Array.from({ length: count }, (_, i) => ({
    nodeId: `node-${i}`,
    branchId: `branch-${i % 4}`,
    poolShare: 20 - i,
    kind: i === 0 ? 'new' : 'practice',
    phase: i === 0 ? 'teach' : 'test',
    fromEchoBuffer: false,
  }));
}

describe('Zero-Echo sessionQueue scheduler', () => {
  it('never schedules a newly taught or failed card immediately next when other cards exist', () => {
    const cards = makeDummyCards(6);
    let state = createSessionState(cards);
    const firstId = state.currentCard!.nodeId;

    // Submit first card as a teach step (must defer to Zero-Echo)
    state = submitSessionCardOutcome(state, {
      passedCleanly: true,
      isTeachStep: true,
      latencyMs: 2000,
    });

    // Next 3 cards must NOT be firstId
    const seenBeforeEcho: string[] = [];
    for (let step = 0; step < 3; step += 1) {
      expect(state.currentCard).not.toBeNull();
      expect(state.currentCard!.nodeId).not.toBe(firstId);
      seenBeforeEcho.push(state.currentCard!.nodeId);
      state = submitSessionCardOutcome(state, {
        passedCleanly: true,
        isTeachStep: false,
        latencyMs: 3000,
      });
    }

    expect(seenBeforeEcho).toHaveLength(3);
    // After 3 intervening cards, the Zero-Echo card resurfaces in 'echo' phase
    expect(state.currentCard?.nodeId).toBe(firstId);
    expect(state.currentCard?.phase).toBe('echo');
    expect(state.currentCard?.fromEchoBuffer).toBe(true);
  });

  it('defers a failed card into the Zero-Echo buffer and graduates it after a clean pass', () => {
    const cards = makeDummyCards(5);
    let state = createSessionState(cards);
    const failedId = state.currentCard!.nodeId;

    // Fail the card in test mode
    state = submitSessionCardOutcome(state, {
      passedCleanly: false,
      isTeachStep: false,
      latencyMs: 9000,
    });

    expect(state.pendingEchoQueue).toHaveLength(1);
    expect(state.currentCard?.nodeId).not.toBe(failedId);

    // Complete remaining cards until failedId returns as an echo check
    let guard = 0;
    while (state.currentCard && state.currentCard.nodeId !== failedId && guard < 10) {
      state = submitSessionCardOutcome(state, {
        passedCleanly: true,
        isTeachStep: state.currentCard.phase === 'teach',
        latencyMs: 3500,
      });
      guard += 1;
    }

    expect(state.currentCard?.nodeId).toBe(failedId);
    expect(state.currentCard?.phase).toBe('echo');

    // Pass the echo check cleanly
    state = submitSessionCardOutcome(state, {
      passedCleanly: true,
      isTeachStep: false,
      latencyMs: 3100,
    });
    expect(state.echoGraduatedCount).toBe(1);
  });

  it('builds a balanced session capped at min(4, remainingNewToday) new cards', () => {
    const cards = buildTrainingSession({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: {},
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 8,
    });

    expect(cards.length).toBe(4);
    const newCount = cards.filter((c) => c.kind === 'new').length;
    expect(newCount).toBe(4);
  });

  it('strictly excludes locked future cards (dueAt > now) from regular scientific sessions', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    let progress: ProgressMap = {};
    QG_ALL_DECISION_IDS.forEach((id, idx) => {
      const rating = idx < 10 ? Rating.Good : Rating.Easy;
      progress = gradeNodeWithFsrs(progress, id, rating, 2000, now).nextProgress;
    });

    // All 60 cards are now scheduled in the future -> 0 due, 0 new
    const queue = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 0,
      now,
    });
    expect(queue).toEqual([]);

    const summary = getScheduleSummary(
      progress,
      QG_ALL_DECISION_IDS,
      createDefaultProfile(),
      now
    );
    expect(summary.dueNowCount).toBe(0);
    expect(summary.lockedCount).toBe(QG_ALL_DECISION_IDS.length);
    expect(summary.nextDueAt).not.toBeNull();
    expect(summary.forecast7Days).toHaveLength(7);
    expect(
      summary.forecast7Days.reduce((acc, d) => acc + d.count, 0)
    ).toBeGreaterThan(0);

    // Dry-run cram mode still builds a practice queue from learned cards
    const dryRun = buildCramDryRunSession({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
    });
    expect(dryRun.length).toBe(10);
  });

  it('enforces dailyNewLimit and supports +4 extra new cards today', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    let profile = setDailyNewLimit(createDefaultProfile(), 5, now);
    expect(getRemainingNewToday(profile, now)).toBe(5);

    profile = recordProfileActivity(profile, { reviews: 5, newLearned: 5 }, now);
    expect(getRemainingNewToday(profile, now)).toBe(0);

    const queueAtCap = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: {},
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: getRemainingNewToday(profile, now),
      now,
    });
    expect(queueAtCap).toEqual([]);

    profile = unlockExtraNewToday(profile, 4, now);
    expect(getRemainingNewToday(profile, now)).toBe(4);

    const queueUnlocked = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: {},
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: getRemainingNewToday(profile, now),
      now,
    });
    expect(queueUnlocked).toHaveLength(4);
    expect(getDateKey(now)).toBe('2026-11-28');
    expect(profile.extraNewUnlockedDate).toBe('2026-11-28');
    expect(profile.extraNewUnlockedCount).toBe(4);
  });

  it('prioritizes Tier 1 new cards before Tier 2 and Tier 3', () => {
    const queue = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: {},
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 8,
    });
    expect(queue).toHaveLength(4);
    for (const card of queue) {
      expect(QG_COLD_START_MAP[card.nodeId]?.tier).toBe(1);
    }
  });

  it('supports focused opening scope with 80/20 interleaving vs 100% pure focus', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const pastDue = new Date('2026-11-28T08:00:00.000Z');
    const slavScope = resolveScopeNodeIds({
      scope: { kind: 'branch', branchId: 'slav-early-bf5' },
      allNodeIds: QG_ALL_DECISION_IDS,
      branches: QG_BRANCHES,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
    });
    expect(slavScope.focusedNodeIds.length).toBeGreaterThanOrEqual(6);

    // Grade one card outside Slav scope in the past so it is due for context check
    let progress: ProgressMap = gradeNodeWithFsrs(
      {},
      slavScope.otherNodeIds[0],
      Rating.Again,
      3000,
      pastDue
    ).nextProgress;

    // 80/20 mode mixes focused cards + context check from other due learned branch
    const mixedFocused = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 8,
      now,
      scopeNodeIds: slavScope.focusedNodeIds,
      otherNodeIds: slavScope.otherNodeIds,
      interleaveFocused: true,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      scopeBranchIds: slavScope.scopeBranchIds,
    });
    const focusedSet = new Set(slavScope.focusedNodeIds);
    expect(mixedFocused.some((c) => focusedSet.has(c.nodeId))).toBe(true);
    expect(mixedFocused.some((c) => c.isContextCheck === true)).toBe(true);

    // 100% mode has zero context checks
    const pureFocused = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 8,
      now,
      scopeNodeIds: slavScope.focusedNodeIds,
      otherNodeIds: slavScope.otherNodeIds,
      interleaveFocused: false,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      scopeBranchIds: slavScope.scopeBranchIds,
    });
    expect(pureFocused.every((c) => focusedSet.has(c.nodeId))).toBe(true);
    expect(pureFocused.some((c) => c.isContextCheck === true)).toBe(false);

    // Respects strict FSRS lock inside focused branch even if other branches have due cards
    for (const id of slavScope.focusedNodeIds) {
      progress = gradeNodeWithFsrs(progress, id, Rating.Easy, 2000, now).nextProgress;
    }
    const lockedFocused = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 0,
      now,
      scopeNodeIds: slavScope.focusedNodeIds,
      otherNodeIds: slavScope.otherNodeIds,
      interleaveFocused: true,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      scopeBranchIds: slavScope.scopeBranchIds,
    });
    expect(lockedFocused).toEqual([]);
  });

  it('builds valid contiguous 3-move chunk drills and mixes plan_check cards in mixed mode', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const past = new Date('2026-11-28T06:00:00.000Z');
    const branchId = 'qgd-knight-nxd5';
    const branchIds = QG_BRANCH_DECISION_IDS[branchId];

    // Seed all moves of qgd-knight-nxd5 as overdue ('Again' schedules 1 minute later < now)
    let progress: ProgressMap = {};
    for (const id of branchIds) {
      progress = gradeNodeWithFsrs(progress, id, Rating.Again, 3000, past).nextProgress;
    }

    const chunk = buildChunkDrill({
      anchorNodeId: branchIds[1],
      branchId,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
    });
    expect(chunk).not.toBeNull();
    expect(chunk!.nodeIds).toEqual([branchIds[1], branchIds[2], branchIds[3]]);
    expect(chunk!.moveNumbers).toEqual([4, 5, 6]);

    const mixedQueue = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 0,
      now,
      trainingFormat: 'mixed',
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
    });
    expect(mixedQueue.some((c) => c.exerciseType === 'chunk3')).toBe(true);
    expect(mixedQueue.some((c) => c.exerciseType === 'plan_check')).toBe(true);
  });
});
