import { describe, expect, it } from 'vitest';
import type { PlanQuiz } from '../types/opening';
import { selectNextPlanQuizIndex, shufflePlanQuiz } from './planQuizUtils';

const SAMPLE_QUIZ: PlanQuiz = {
  question: 'Какой главный план белых?',
  options: [
    { label: 'Правильный ход', explanation: 'Верно' },
    { label: 'Ложный ход A', explanation: 'Неверно A' },
    { label: 'Ложный ход B', explanation: 'Неверно B' },
  ],
  correctIndex: 0,
};

describe('planQuizUtils shuffling and question rotation', () => {
  it('preserves options and remaps correctIndex uniformly across 0, 1, 2', () => {
    const seenIndices = new Set<number>();

    for (let i = 0; i < 100; i += 1) {
      const shuffled = shufflePlanQuiz(SAMPLE_QUIZ);
      expect(shuffled.options).toHaveLength(3);
      expect([0, 1, 2]).toContain(shuffled.correctIndex);
      expect(shuffled.options[shuffled.correctIndex].label).toBe(
        'Правильный ход'
      );

      const labels = new Set(shuffled.options.map((o) => o.label));
      expect(labels).toEqual(
        new Set(['Правильный ход', 'Ложный ход A', 'Ложный ход B'])
      );
      seenIndices.add(shuffled.correctIndex);
    }

    expect(seenIndices).toEqual(new Set([0, 1, 2]));
  });

  it('rotates question indices without repeating the previous question', () => {
    expect(selectNextPlanQuizIndex(3, 0)).toBe(1);
    expect(selectNextPlanQuizIndex(3, 1)).toBe(2);
    expect(selectNextPlanQuizIndex(3, 2)).toBe(0);

    const initial = selectNextPlanQuizIndex(3, undefined, () => 0.4);
    expect(initial).toBe(1);
    expect(selectNextPlanQuizIndex(1, 0)).toBe(0);
  });
});
