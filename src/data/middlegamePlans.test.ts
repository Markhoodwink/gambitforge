import { describe, expect, it } from 'vitest';
import { QG_BRANCHES } from './queensGambitRepertoire';
import { MIDDLEGAME_PLANS } from './middlegamePlans';

const VALID_SQUARE_RE = /^[a-h][1-8]$/;

describe('middlegamePlans coverage and geometry validation', () => {
  it('provides 3 distinct Russian quizzes per branch (42 total) and valid geometry for all 14 branches', () => {
    expect(QG_BRANCHES).toHaveLength(14);
    let totalQuizzes = 0;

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

      expect(plan.planQuizzes).toHaveLength(3);
      const uniqueQuestions = new Set(
        plan.planQuizzes.map((q) => q.question.trim())
      );
      expect(uniqueQuestions.size).toBe(3);

      for (const quiz of plan.planQuizzes) {
        totalQuizzes += 1;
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

    expect(totalQuizzes).toBe(42);
  });
});
