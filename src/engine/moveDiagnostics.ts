import { Chess } from 'chess.js';
import type * as cg from 'chessground/types';
import {
  stockfishEngine,
  type StockfishEvalResult,
} from './stockfishWorker';

export type UnexpectedMoveDiagnosis =
  | { kind: 'alternative'; evalDropCp: number }
  | { kind: 'blunder'; evalDropCp: number };

const evalCache = new Map<string, StockfishEvalResult>();

export function clearEvalCache(): void {
  evalCache.clear();
}

export async function evaluateWithCache(
  fen: string,
  depth = 10
): Promise<StockfishEvalResult> {
  const key = `${depth}:${fen}`;
  const cached = evalCache.get(key);
  if (cached) return cached;

  const result = await stockfishEngine.evaluatePosition(fen, depth);
  evalCache.set(key, result);
  return result;
}

/**
 * Classifies an off-repertoire White move by centipawn loss relative to the
 * expected/baseline evaluation (from White's perspective):
 * - evalDropCp <= 40: Playable Alternative (no penalty)
 * - evalDropCp > 40: Real Mistake / Blunder
 */
export function classifyUnexpectedMove(
  expectedEvalCp: number,
  playedEvalCp: number
): UnexpectedMoveDiagnosis {
  const evalDropCp = Math.max(0, expectedEvalCp - playedEvalCp);
  if (evalDropCp <= 40) {
    return { kind: 'alternative', evalDropCp };
  }
  return { kind: 'blunder', evalDropCp };
}

export interface LiveMoveDiagnosisResult {
  kind: 'alternative' | 'blunder';
  evalDropCp: number;
  refutationSan?: string;
  refutationOrig?: cg.Key;
  refutationDest?: cg.Key;
  afterRefutationFen?: string;
}

export async function diagnoseUnexpectedMove(
  preMoveFen: string,
  afterUserMoveFen: string,
  expectedMoveSan?: string
): Promise<LiveMoveDiagnosisResult> {
  // Evaluate baseline (or expectedMove resulting position) vs user's resulting position
  let baselineEvalCp: number;
  if (expectedMoveSan) {
    const expChess = new Chess(preMoveFen);
    expChess.move(expectedMoveSan);
    const expEval = await evaluateWithCache(expChess.fen(), 10);
    baselineEvalCp = expEval.scoreCp;
  } else {
    const preEval = await evaluateWithCache(preMoveFen, 10);
    baselineEvalCp = preEval.scoreCp;
  }

  const playedEval = await evaluateWithCache(afterUserMoveFen, 10);
  const classified = classifyUnexpectedMove(baselineEvalCp, playedEval.scoreCp);

  if (classified.kind === 'alternative') {
    return {
      kind: 'alternative',
      evalDropCp: classified.evalDropCp,
    };
  }

  // Play Stockfish's best refutation move on the board
  const afterChess = new Chess(afterUserMoveFen);
  let refutationSan = playedEval.bestMoveSan;
  let refutationOrig: cg.Key | undefined;
  let refutationDest: cg.Key | undefined;
  let afterRefutationFen: string | undefined;

  if (playedEval.bestMoveUci && playedEval.bestMoveUci.length >= 4) {
    try {
      const m = afterChess.move({
        from: playedEval.bestMoveUci.slice(0, 2),
        to: playedEval.bestMoveUci.slice(2, 4),
        promotion:
          playedEval.bestMoveUci.length > 4
            ? playedEval.bestMoveUci[4]
            : undefined,
      });
      if (m) {
        refutationSan = m.san;
        refutationOrig = m.from as cg.Key;
        refutationDest = m.to as cg.Key;
        afterRefutationFen = afterChess.fen();
      }
    } catch {
      // Ignore if move could not be applied
    }
  }

  return {
    kind: 'blunder',
    evalDropCp: classified.evalDropCp,
    refutationSan,
    refutationOrig,
    refutationDest,
    afterRefutationFen,
  };
}
