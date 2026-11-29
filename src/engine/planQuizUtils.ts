import type { MiddlegameQuizOption, PlanQuiz } from '../types/opening';

export interface ShuffledPlanQuiz {
  question: string;
  options: [MiddlegameQuizOption, MiddlegameQuizOption, MiddlegameQuizOption];
  correctIndex: 0 | 1 | 2;
}

/**
 * Fisher-Yates shuffle on the 3 quiz options, remapping `correctIndex`
 * so the right answer is uniformly distributed across positions 0, 1, and 2.
 */
export function shufflePlanQuiz(
  quiz: PlanQuiz,
  rng: () => number = Math.random
): ShuffledPlanQuiz {
  const indexed = quiz.options.map((option, originalIdx) => ({
    option,
    isCorrect: originalIdx === quiz.correctIndex,
  }));

  for (let i = indexed.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = indexed[i];
    indexed[i] = indexed[j];
    indexed[j] = tmp;
  }

  const nextCorrectIndex = indexed.findIndex((item) => item.isCorrect);
  return {
    question: quiz.question,
    options: [indexed[0].option, indexed[1].option, indexed[2].option],
    correctIndex: (nextCorrectIndex >= 0 ? nextCorrectIndex : 0) as 0 | 1 | 2,
  };
}

/**
 * Selects the next question index without repeating `lastQuestionIndex`.
 */
export function selectNextPlanQuizIndex(
  totalQuizzes: number,
  lastQuestionIndex?: number,
  rng: () => number = Math.random
): number {
  if (totalQuizzes <= 1) return 0;
  if (
    typeof lastQuestionIndex === 'number' &&
    lastQuestionIndex >= 0 &&
    lastQuestionIndex < totalQuizzes
  ) {
    return (lastQuestionIndex + 1) % totalQuizzes;
  }
  return Math.floor(rng() * totalQuizzes) % totalQuizzes;
}
