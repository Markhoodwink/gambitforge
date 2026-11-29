import { Chess } from 'chess.js';
import type * as cg from 'chessground/types';
import type { PlayerColor } from '../types/opening';
import {
  stockfishEngine,
  type StockfishEvalResult,
} from './stockfishWorker';

export const STRONG_EQUIVALENT_CP = 35;
export const PLAYABLE_THRESHOLD_CP = 60;

export type UnexpectedMoveDiagnosis =
  | {
      kind: 'alternative';
      tier: 'strong_equivalent' | 'playable_alternative';
      evalDropCp: number;
    }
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
 * Classifies an off-repertoire move by centipawn loss relative to the
 * expected/baseline evaluation (both normalized to White's perspective):
 * - White loss = expectedEvalCp - playedEvalCp
 * - Black loss = playedEvalCp - expectedEvalCp
 * - evalDropCp <= 35: strong_equivalent (counts as solved in Flexible mode)
 * - evalDropCp <= 60 (or custom thresholdCp): playable_alternative (no penalty in Strict mode)
 * - evalDropCp > thresholdCp: blunder
 */
export function classifyUnexpectedMove(
  expectedEvalCp: number,
  playedEvalCp: number,
  thresholdCp: number = PLAYABLE_THRESHOLD_CP,
  playerColor: PlayerColor = 'white'
): UnexpectedMoveDiagnosis {
  const rawDrop =
    playerColor === 'white'
      ? expectedEvalCp - playedEvalCp
      : playedEvalCp - expectedEvalCp;
  const evalDropCp = Math.max(0, rawDrop);
  if (evalDropCp <= STRONG_EQUIVALENT_CP && STRONG_EQUIVALENT_CP <= thresholdCp) {
    return {
      kind: 'alternative',
      tier: 'strong_equivalent',
      evalDropCp,
    };
  }
  if (evalDropCp <= thresholdCp) {
    return {
      kind: 'alternative',
      tier: 'playable_alternative',
      evalDropCp,
    };
  }
  return { kind: 'blunder', evalDropCp };
}

export interface LiveMoveDiagnosisResult {
  kind: 'alternative' | 'blunder';
  tier?: 'strong_equivalent' | 'playable_alternative';
  evalDropCp: number;
  refutationSan?: string;
  refutationOrig?: cg.Key;
  refutationDest?: cg.Key;
  afterRefutationFen?: string;
}

export async function diagnoseUnexpectedMove(
  preMoveFen: string,
  afterUserMoveFen: string,
  expectedMoveSan?: string,
  thresholdCp: number = PLAYABLE_THRESHOLD_CP,
  playerColor?: PlayerColor
): Promise<LiveMoveDiagnosisResult> {
  const resolvedColor: PlayerColor =
    playerColor ?? (new Chess(preMoveFen).turn() === 'b' ? 'black' : 'white');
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
  const classified = classifyUnexpectedMove(
    baselineEvalCp,
    playedEval.scoreCp,
    thresholdCp,
    resolvedColor
  );

  if (classified.kind === 'alternative') {
    return {
      kind: 'alternative',
      tier: classified.tier,
      evalDropCp: classified.evalDropCp,
    };
  }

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
