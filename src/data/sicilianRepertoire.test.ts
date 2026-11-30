import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { APP_CHANGELOG, APP_VERSION } from './appChangelog';
import {
  isSharedFenAcrossEnabledDecks,
  OPENINGS_REGISTRY,
} from './openingsRegistry';
import { SICILIAN_ACCELERATED_DRAGON_DECK } from './sicilianAcceleratedDragonRepertoire';
import {
  SICILIAN_ANTI_ALL_DECISION_IDS,
  SICILIAN_ANTI_DECK,
} from './sicilianAntiRepertoire';
import { SICILIAN_DRAGON_DECK } from './sicilianDragonRepertoire';
import {
  SICILIAN_NAJDORF_ALL_DECISION_IDS,
  SICILIAN_NAJDORF_DECK,
} from './sicilianNajdorfRepertoire';
import { SICILIAN_TAIMANOV_DECK } from './sicilianTaimanovRepertoire';
import {
  normalizeFen,
  validateOpeningGraph,
} from '../engine/openingGraph';

const ALL_SICILIAN_DECKS = [
  { deck: SICILIAN_ANTI_DECK, expectedBranches: 8 },
  { deck: SICILIAN_NAJDORF_DECK, expectedBranches: 6 },
  { deck: SICILIAN_DRAGON_DECK, expectedBranches: 5 },
  { deck: SICILIAN_ACCELERATED_DRAGON_DECK, expectedBranches: 5 },
  { deck: SICILIAN_TAIMANOV_DECK, expectedBranches: 5 },
];

describe('Sicilian Defense full suite (5 decks, 29 branches, 87 quizzes)', () => {
  it.each(ALL_SICILIAN_DECKS)(
    'validates $deck.id ($expectedBranches branches, nodes, coldStartMap, and 3x planQuizzes)',
    ({ deck, expectedBranches }) => {
      expect(deck.branches).toHaveLength(expectedBranches);
      expect(OPENINGS_REGISTRY.some((d) => d.id === deck.id)).toBe(true);

      const validation = validateOpeningGraph(deck.graph, deck.rootId, 'black');
      expect(validation.valid).toBe(true);
      expect(validation.errors).toEqual([]);

      for (const id of deck.allDecisionIds) {
        const node = deck.graph[id];
        expect(node).toBeDefined();
        expect(node.turn).toBe('b');
        expect(node.playerColor).toBe('black');
        expect(node.expectedMove).toBeDefined();

        const ctx = deck.coldStartMap[id];
        expect(ctx).toBeDefined();
        expect(ctx.playerColor).toBe('black');
        const preChess = new Chess(ctx.preBlackFen);
        const reply = preChess.move(ctx.blackMoveSan);
        expect(reply).toBeTruthy();
        expect(normalizeFen(preChess.fen())).toBe(normalizeFen(ctx.targetFen));
      }

      for (const branch of deck.branches) {
        expect(deck.branchDecisionIds[branch.id]?.length).toBeGreaterThan(0);
        const plan = deck.middlegamePlans[branch.id];
        expect(plan).toBeDefined();
        expect(plan.planQuizzes).toHaveLength(3);
        for (const quiz of plan.planQuizzes!) {
          expect(quiz.question.trim().length).toBeGreaterThan(0);
          expect(quiz.options).toHaveLength(3);
          expect([0, 1, 2]).toContain(quiz.correctIndex);
          const uniqueLabels = new Set(quiz.options.map((o) => o.label.trim()));
          expect(uniqueLabels.size).toBe(3);
          for (const opt of quiz.options) {
            expect(opt.label.trim().length).toBeGreaterThan(0);
            expect(opt.explanation.trim().length).toBeGreaterThan(0);
          }
        }
      }
    }
  );

  it('keeps zero overlapping decision-node IDs between sicilian-anti and mainline Sicilian decks and detects shared FENs across Najdorf & Dragon', () => {
    const antiSet = new Set(SICILIAN_ANTI_ALL_DECISION_IDS);
    for (const id of SICILIAN_NAJDORF_ALL_DECISION_IDS) {
      expect(antiSet.has(id)).toBe(false);
    }

    // Shared position after 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3
    const sharedChess = new Chess();
    for (const m of ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3']) {
      sharedChess.move(m);
    }
    expect(isSharedFenAcrossEnabledDecks(sharedChess.fen())).toBe(true);

    // Unique Najdorf position (after 6. Be3) is not shared with Dragon (which plays 5... g6)
    const uniqueChess = new Chess();
    for (const m of ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3']) {
      uniqueChess.move(m);
    }
    expect(isSharedFenAcrossEnabledDecks(uniqueChess.fen())).toBe(false);
  });

  it('matches APP_VERSION to package.json version and provides non-empty Russian changelog entries', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_CHANGELOG.length).toBeGreaterThanOrEqual(3);
    for (const entry of APP_CHANGELOG) {
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.highlights.length).toBeGreaterThan(0);
      for (const h of entry.highlights) {
        expect(h.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
