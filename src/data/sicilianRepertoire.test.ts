import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  isSharedFenAcrossEnabledDecks,
  OPENINGS_REGISTRY,
} from './openingsRegistry';
import {
  SICILIAN_ANTI_ALL_DECISION_IDS,
  SICILIAN_ANTI_BRANCH_DECISION_IDS,
  SICILIAN_ANTI_BRANCHES,
  SICILIAN_ANTI_COLD_START_MAP,
  SICILIAN_ANTI_DECK,
  SICILIAN_ANTI_NODES,
  SICILIAN_ANTI_PLANS,
  SICILIAN_ANTI_ROOT_ID,
} from './sicilianAntiRepertoire';
import {
  SICILIAN_NAJDORF_ALL_DECISION_IDS,
  SICILIAN_NAJDORF_BRANCH_DECISION_IDS,
  SICILIAN_NAJDORF_BRANCHES,
  SICILIAN_NAJDORF_COLD_START_MAP,
  SICILIAN_NAJDORF_DECK,
  SICILIAN_NAJDORF_NODES,
  SICILIAN_NAJDORF_PLANS,
  SICILIAN_NAJDORF_ROOT_ID,
} from './sicilianNajdorfRepertoire';
import {
  normalizeFen,
  validateOpeningGraph,
} from '../engine/openingGraph';

describe('Sicilian Defense decks (sicilian-anti & sicilian-najdorf)', () => {
  it('validates all 8 Anti-Sicilian branches, nodes, coldStartMap, and 24 planQuizzes', () => {
    expect(SICILIAN_ANTI_BRANCHES).toHaveLength(8);

    const validation = validateOpeningGraph(
      SICILIAN_ANTI_NODES,
      SICILIAN_ANTI_ROOT_ID,
      'black'
    );
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);

    for (const id of SICILIAN_ANTI_ALL_DECISION_IDS) {
      const node = SICILIAN_ANTI_NODES[id];
      expect(node).toBeDefined();
      expect(node.turn).toBe('b');
      expect(node.playerColor).toBe('black');
      expect(node.expectedMove).toBeDefined();

      const ctx = SICILIAN_ANTI_COLD_START_MAP[id];
      expect(ctx).toBeDefined();
      expect(ctx.playerColor).toBe('black');
      const preChess = new Chess(ctx.preBlackFen);
      const reply = preChess.move(ctx.blackMoveSan);
      expect(reply).toBeTruthy();
      expect(normalizeFen(preChess.fen())).toBe(normalizeFen(ctx.targetFen));
    }

    for (const branch of SICILIAN_ANTI_BRANCHES) {
      expect(SICILIAN_ANTI_BRANCH_DECISION_IDS[branch.id]?.length).toBeGreaterThan(0);
      const plan = SICILIAN_ANTI_PLANS[branch.id];
      expect(plan).toBeDefined();
      expect(plan.planQuizzes).toHaveLength(3);
      for (const quiz of plan.planQuizzes!) {
        expect(quiz.options).toHaveLength(3);
        expect(quiz.correctIndex).toBeGreaterThanOrEqual(0);
        expect(quiz.correctIndex).toBeLessThan(3);
      }
    }
  });

  it('validates all 6 Najdorf branches, nodes, coldStartMap, and 18 planQuizzes', () => {
    expect(SICILIAN_NAJDORF_BRANCHES).toHaveLength(6);

    const validation = validateOpeningGraph(
      SICILIAN_NAJDORF_NODES,
      SICILIAN_NAJDORF_ROOT_ID,
      'black'
    );
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);

    for (const id of SICILIAN_NAJDORF_ALL_DECISION_IDS) {
      const node = SICILIAN_NAJDORF_NODES[id];
      expect(node).toBeDefined();
      expect(node.turn).toBe('b');
      expect(node.playerColor).toBe('black');
      expect(node.expectedMove).toBeDefined();

      const ctx = SICILIAN_NAJDORF_COLD_START_MAP[id];
      expect(ctx).toBeDefined();
      expect(ctx.playerColor).toBe('black');
      const preChess = new Chess(ctx.preBlackFen);
      const reply = preChess.move(ctx.blackMoveSan);
      expect(reply).toBeTruthy();
      expect(normalizeFen(preChess.fen())).toBe(normalizeFen(ctx.targetFen));
    }

    for (const branch of SICILIAN_NAJDORF_BRANCHES) {
      expect(SICILIAN_NAJDORF_BRANCH_DECISION_IDS[branch.id]?.length).toBeGreaterThan(0);
      const plan = SICILIAN_NAJDORF_PLANS[branch.id];
      expect(plan).toBeDefined();
      expect(plan.planQuizzes).toHaveLength(3);
      for (const quiz of plan.planQuizzes!) {
        expect(quiz.options).toHaveLength(3);
        expect(quiz.correctIndex).toBeGreaterThanOrEqual(0);
        expect(quiz.correctIndex).toBeLessThan(3);
      }
    }
  });

  it('keeps zero overlapping decision-node IDs between sicilian-anti and sicilian-najdorf and registers both decks', () => {
    const antiSet = new Set(SICILIAN_ANTI_ALL_DECISION_IDS);
    for (const id of SICILIAN_NAJDORF_ALL_DECISION_IDS) {
      expect(antiSet.has(id)).toBe(false);
    }

    expect(OPENINGS_REGISTRY.some((d) => d.id === SICILIAN_ANTI_DECK.id)).toBe(true);
    expect(OPENINGS_REGISTRY.some((d) => d.id === SICILIAN_NAJDORF_DECK.id)).toBe(true);

    // Unique Najdorf FEN is not shared with Anti-Sicilians
    expect(
      isSharedFenAcrossEnabledDecks(
        SICILIAN_NAJDORF_NODES[SICILIAN_NAJDORF_ALL_DECISION_IDS[0]].fen
      )
    ).toBe(false);
  });
});
