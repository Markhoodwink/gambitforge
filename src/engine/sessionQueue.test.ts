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
  normalizeDailyNewLimit,
  recordPlanQuizAnswer,
  recordProfileActivity,
  setDailyNewLimit,
  unlockExtraNewToday,
} from './profileStore';
import {
  getCardRetrievability,
  gradeNodeWithFsrs,
  markNodeAsTaught,
} from './progressStore';
import {
  buildChunkDrill,
  buildCramDryRunSession,
  buildSmartSessionQueue,
  buildTrainingSession,
  createSessionState,
  formatScheduleDayLabel,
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
    let profile = setDailyNewLimit(createDefaultProfile(), 4, now);
    expect(getRemainingNewToday(profile, now)).toBe(4);

    profile = recordProfileActivity(profile, { reviews: 4, newLearned: 4 }, now);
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
    expect(
      mixedQueue.some(
        (c) => c.exerciseType === 'chunk4' || c.exerciseType === 'chunk3'
      )
    ).toBe(true);
    expect(mixedQueue.some((c) => c.exerciseType === 'plan_check')).toBe(true);
  });

  it('builds 3-, 4-, and 5-move chunk drills and gracefully clamps if fewer moves remain', () => {
    const past = new Date('2026-11-28T06:00:00.000Z');
    const branchId = 'qgd-knight-nxd5';
    const branchIds = QG_BRANCH_DECISION_IDS[branchId];
    // branchIds has 6 decision nodes: [idx 0..5]
    let progress: ProgressMap = {};
    for (const id of branchIds) {
      progress = gradeNodeWithFsrs(progress, id, Rating.Again, 3000, past).nextProgress;
    }

    // 4-move chunk
    const chunk4 = buildChunkDrill({
      anchorNodeId: branchIds[1],
      branchId,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
      targetLength: 4,
    });
    expect(chunk4).not.toBeNull();
    expect(chunk4!.nodeIds).toHaveLength(4);

    // 5-move chunk
    const chunk5 = buildChunkDrill({
      anchorNodeId: branchIds[1],
      branchId,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
      targetLength: 5,
    });
    expect(chunk5).not.toBeNull();
    expect(chunk5!.nodeIds).toHaveLength(5);

    // Clamping: when only 3 moves are learned/seen, targetLength: 5 clamps to 3
    let partialProgress: ProgressMap = {};
    for (let i = 0; i < 3; i++) {
      partialProgress = gradeNodeWithFsrs(
        partialProgress,
        branchIds[i],
        Rating.Again,
        3000,
        past
      ).nextProgress;
    }
    const clampedChunk = buildChunkDrill({
      anchorNodeId: branchIds[1],
      branchId,
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      progress: partialProgress,
      coldStartMap: QG_COLD_START_MAP,
      targetLength: 5,
    });
    expect(clampedChunk).not.toBeNull();
    expect(clampedChunk!.nodeIds).toHaveLength(3);
  });

  it('transitions a taught card out of new immediately and respects planQuizHistory cooldowns', () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    const initialQueue = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: {},
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 6,
      now,
    });
    const firstNewId = initialQueue[0].nodeId;
    expect(initialQueue[0].phase).toBe('teach');

    // Teaching immediately marks node as learning and consumes 1 daily new slot
    const afterTeachProgress = markNodeAsTaught({}, firstNewId, now);
    expect(afterTeachProgress[firstNewId].status).toBe('learning');
    expect(afterTeachProgress[firstNewId].attempts).toBe(1);

    const profileAfterTeach = recordProfileActivity(
      createDefaultProfile(),
      { reviews: 1, correct: 1, newLearned: 1 },
      now
    );
    expect(getRemainingNewToday(profileAfterTeach, now)).toBe(5);

    // Rebuilding session (e.g. after switching tabs) MUST NOT show firstNewId as 'teach' again
    const rebuiltQueue = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: afterTeachProgress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: getRemainingNewToday(profileAfterTeach, now),
      now,
    });
    const rebuiltCard = rebuiltQueue.find((c) => c.nodeId === firstNewId);
    expect(rebuiltCard?.kind).toBe('due');
    expect(rebuiltCard?.phase).toBe('test');

    // Plan Quiz SRS cooldown test (3d -> 7d -> 14d -> 30d; wrong -> 1d)
    const past = new Date('2026-11-29T06:00:00.000Z');
    const branchId = 'qgd-knight-nxd5';
    let branchProgress: ProgressMap = {};
    for (const id of QG_BRANCH_DECISION_IDS[branchId]) {
      branchProgress = gradeNodeWithFsrs(
        branchProgress,
        id,
        Rating.Again,
        3000,
        past
      ).nextProgress;
    }

    let prof = recordPlanQuizAnswer(createDefaultProfile(), branchId, true, now);
    expect(prof.planQuizHistory?.[branchId]?.streak).toBe(1);

    // Within 3-day cooldown -> no plan_check for that branch
    const suppressed = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: branchProgress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 0,
      now: new Date(now.getTime() + 2 * 86400000),
      scopeNodeIds: QG_BRANCH_DECISION_IDS[branchId],
      scopeBranchIds: [branchId],
      trainingFormat: 'mixed',
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      planQuizHistory: prof.planQuizHistory,
    });
    expect(suppressed.some((c) => c.exerciseType === 'plan_check')).toBe(false);

    // After 3-day cooldown expires -> plan_check returns
    const afterCooldown = new Date(now.getTime() + 3 * 86400000 + 60000);
    const unlocked = buildSmartSessionQueue({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: branchProgress,
      coldStartMap: QG_COLD_START_MAP,
      remainingNewToday: 0,
      now: afterCooldown,
      scopeNodeIds: QG_BRANCH_DECISION_IDS[branchId],
      scopeBranchIds: [branchId],
      trainingFormat: 'mixed',
      branchDecisionIds: QG_BRANCH_DECISION_IDS,
      planQuizHistory: prof.planQuizHistory,
    });
    expect(unlocked.some((c) => c.exerciseType === 'plan_check')).toBe(true);

    // Wrong answer resets streak to 0 and schedules 1-day cooldown
    prof = recordPlanQuizAnswer(prof, branchId, false, afterCooldown);
    expect(prof.planQuizHistory?.[branchId]?.streak).toBe(0);
    const diffDays = Math.round(
      (Date.parse(prof.planQuizHistory![branchId].nextDueAt) -
        afterCooldown.getTime()) /
        86400000
    );
    expect(diffDays).toBe(1);
  });

  it('aligns formatScheduleDayLabel with forecast7Days calendar days, normalizes legacy limits, and decays retrievability smoothly', () => {
    // 1. Calendar-day consistency: 10:00 Sunday -> 04:00 Tuesday is 42h (< 48h),
    // but it is day +2 (Tuesday), NEVER 'завтра'
    const sundayMorning = new Date(2026, 10, 29, 10, 0, 0); // Sun Nov 29
    const mondayMorning = new Date(2026, 10, 30, 8, 0, 0); // Mon Nov 30 (+1)
    const tuesdayEarly = new Date(2026, 11, 1, 4, 0, 0); // Tue Dec 1 (+2, 42h away)

    expect(formatScheduleDayLabel(mondayMorning, sundayMorning)).toBe('завтра');
    const tuesdayLabel = formatScheduleDayLabel(tuesdayEarly, sundayMorning);
    expect(tuesdayLabel).not.toBe('завтра');
    expect(tuesdayLabel).toBe('Вт · 2 дн.');

    // Verify forecast7Days buckets match: index 1 = Завтра (Mon), index 2 = Вт (Tue)
    const p1 = gradeNodeWithFsrs({}, 'n-mon', Rating.Good, 5000, sundayMorning);
    const p2 = gradeNodeWithFsrs(
      p1.nextProgress,
      'n-tue',
      Rating.Good,
      5000,
      sundayMorning
    );
    p2.nextProgress['n-mon'].card.due = mondayMorning.toISOString();
    p2.nextProgress['n-tue'].card.due = tuesdayEarly.toISOString();
    const summary = getScheduleSummary(
      p2.nextProgress,
      ['n-mon', 'n-tue'],
      createDefaultProfile(),
      sundayMorning
    );
    expect(summary.forecast7Days[1].count).toBe(1);
    expect(summary.forecast7Days[2].count).toBe(1);

    // 2. Legacy dailyNewLimit normalization
    expect(normalizeDailyNewLimit(5)).toBe(4);
    expect(normalizeDailyNewLimit(8)).toBe(6);
    expect(normalizeDailyNewLimit(12)).toBe(10);
    expect(normalizeDailyNewLimit(undefined)).toBe(6);

    // 3. Fractional retrievability decreases smoothly over hours for low-stability cards
    const graded = gradeNodeWithFsrs({}, 'n-decay', Rating.Hard, 13000, sundayMorning);
    const atReview = getCardRetrievability(graded.record, sundayMorning);
    const tenHoursLater = getCardRetrievability(
      graded.record,
      new Date(sundayMorning.getTime() + 10 * 3600000)
    );
    expect(atReview).toBeCloseTo(1, 3);
    expect(tenHoursLater).toBeLessThan(0.99);
    expect(tenHoursLater).toBeGreaterThan(0.85);
  });
});
