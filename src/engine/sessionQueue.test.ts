import { describe, expect, it } from 'vitest';
import {
  QG_ALL_DECISION_IDS,
  QG_COLD_START_MAP,
} from '../data/queensGambitRepertoire';
import {
  buildTrainingSession,
  createSessionState,
  submitSessionCardOutcome,
  type SessionCard,
} from './sessionQueue';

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

  it('builds a balanced 12-card session from the 60 Queen’s Gambit nodes', () => {
    const cards = buildTrainingSession({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: {},
      coldStartMap: QG_COLD_START_MAP,
    });

    expect(cards.length).toBeGreaterThanOrEqual(6);
    expect(cards.length).toBeLessThanOrEqual(12);
    // First session on empty progress should include up to 4 new cards + topped-up practice
    const newCount = cards.filter((c) => c.kind === 'new').length;
    expect(newCount).toBe(4);
  });
});
