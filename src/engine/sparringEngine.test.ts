import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import {
  QG_ALL_DECISION_IDS,
  QG_COLD_START_MAP,
  QG_NODES,
  QG_ROOT_ID,
} from '../data/queensGambitRepertoire';
import { gradeNodeWithFsrs } from './progressStore';
import { buildWeakSpotSession, createSessionState, submitSessionCardOutcome } from './sessionQueue';
import { classifyWhiteMove, selectWeightedReply } from './sparringEngine';
import { stockfishEngine } from './stockfishWorker';

describe('sparringEngine & Stockfish fallback behavior', () => {
  it('classifies White moves accurately by book match and centipawn loss', () => {
    expect(classifyWhiteMove({ isBookMove: true, cpLoss: 80 })).toBe('theory');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 20 })).toBe('excellent');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 35 })).toBe('excellent');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 75 })).toBe('inaccuracy');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 150 })).toBe('mistake');
  });

  it('selects weighted opponent replies respecting focus filter and mastery bonus', () => {
    const replies = QG_NODES[QG_ROOT_ID].opponentReplies ?? [];
    expect(replies.length).toBe(8);

    const slavReply = selectWeightedReply(replies, {}, '2... c6');
    expect(slavReply?.san).toBe('c6');

    const rollZero = selectWeightedReply(replies, {}, 'all', () => 0);
    expect(rollZero?.san).toBe(replies[0].san);

    const rollHigh = selectWeightedReply(replies, {}, 'all', () => 0.9999);
    expect(rollHigh?.san).toBe(replies[replies.length - 1].san);
  });

  it('triggers off-book deviation in deviate style when probability is 1', async () => {
    // At move 3 after 1. d4 d5 2. c4 e6 3. Nc3, book replies are Nf6 and Be7
    const fen = 'rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq - 1 3';
    const res = await stockfishEngine.getOpponentMove(fen, 'deviate', {
      alreadyDeviated: false,
      deviationProbability: 1,
    });
    expect(res.san).toBeTruthy();
    expect(res.isDeviation).toBe(true);
    expect(res.isBook).toBe(false);
  });

  it('builds targeted weak-spot sessions that still honor Zero-Echo cooldowns', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const prog = gradeNodeWithFsrs({}, QG_ALL_DECISION_IDS[0], Rating.Again, 9000, now).nextProgress;

    const cards = buildWeakSpotSession({
      weakNodeIds: [QG_ALL_DECISION_IDS[0]],
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: prog,
      coldStartMap: QG_COLD_START_MAP,
    });

    expect(cards.length).toBeGreaterThanOrEqual(4);
    let state = createSessionState(cards);
    const firstId = state.currentCard!.nodeId;
    state = submitSessionCardOutcome(state, {
      passedCleanly: false,
      isTeachStep: false,
      latencyMs: 5000,
    });

    expect(state.currentCard?.nodeId).not.toBe(firstId);
    expect(state.pendingEchoQueue).toHaveLength(1);
  });
});
