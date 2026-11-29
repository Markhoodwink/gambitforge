import { describe, expect, it } from 'vitest';
import { QG_BRANCHES } from './queensGambitRepertoire';
import { MIDDLEGAME_PLANS } from './middlegamePlans';

const VALID_SQUARE_RE = /^[a-h][1-8]$/;

describe('middlegamePlans coverage and geometry validation', () => {
  it('provides a complete Russian middlegame blueprint, valid quiz, and valid squares for all 14 branches', () => {
    expect(QG_BRANCHES).toHaveLength(14);
    for (const branch of QG_BRANCHES) {
      const plan = MIDDLEGAME_PLANS[branch.id];
      expect(plan).toBeDefined();
      expect(plan.structureName.trim().length).toBeGreaterThan(0);
      expect(plan.keyBreak.trim().length).toBeGreaterThan(0);
      expect(plan.whitePlan.length).toBeGreaterThanOrEqual(2);
      expect(plan.blackCounterplay.trim().length).toBeGreaterThan(0);

      for (const arrow of plan.planArrows) {
        expect(arrow.orig).toMatch(VALID_SQUARE_RE);
        expect(arrow.dest).toMatch(VALID_SQUARE_RE);
      }
      for (const hl of plan.planHighlights) {
        expect(hl.square).toMatch(VALID_SQUARE_RE);
      }

      expect(plan.planQuiz.options).toHaveLength(3);
      expect(plan.planQuiz.correctIndex).toBeGreaterThanOrEqual(0);
      expect(plan.planQuiz.correctIndex).toBeLessThan(3);
      for (const opt of plan.planQuiz.options) {
        expect(opt.label.trim().length).toBeGreaterThan(0);
        expect(opt.explanation.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
