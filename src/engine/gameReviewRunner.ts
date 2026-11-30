import { safeCreateChess } from './chessUtils';
import {
  buildGameReviewReport,
  classifyMove,
  getGenuineSacrificedPiece,
  parseReviewPgn,
  pvUciToSan,
  uciToSanSafe,
  type GameReviewReport,
  type MoveClassification,
  type ParsedPgnGame,
  type PositionEval,
} from './gameReviewEngine';
import { stockfishEngine } from './stockfishWorker';
import { analyzeTacticalMove } from './tacticalExplainer';

export type ReviewSpeedPreset = 'fast' | 'deep';

export const REVIEW_DEPTH_BY_PRESET: Record<ReviewSpeedPreset, number> = {
  fast: 11,
  deep: 15,
};

export interface ReviewProgress {
  currentPly: number;
  totalPlies: number;
  percent: number;
}

const reviewCache = new Map<string, GameReviewReport>();

function buildCacheKey(parsed: ParsedPgnGame, depth: number): string {
  const movesKey = parsed.frames.map((f) => f.uci).join(' ');
  return `${depth}::${parsed.headers.white}::${parsed.headers.black}::${movesKey}`;
}

export async function runFullGameReview(params: {
  pgnOrMoves: string;
  preset?: ReviewSpeedPreset;
  depth?: number;
  onProgress?: (progress: ReviewProgress) => void;
  signal?: AbortSignal;
}): Promise<GameReviewReport> {
  const {
    pgnOrMoves,
    preset = 'fast',
    depth = REVIEW_DEPTH_BY_PRESET[preset],
    onProgress,
    signal,
  } = params;

  const parsed = parseReviewPgn(pgnOrMoves);
  if (!parsed) {
    throw new Error('Не удалось распознать PGN или список ходов.');
  }

  const cacheKey = buildCacheKey(parsed, depth);
  const cached = reviewCache.get(cacheKey);
  if (cached) {
    onProgress?.({
      currentPly: parsed.frames.length + 1,
      totalPlies: parsed.frames.length + 1,
      percent: 100,
    });
    return cached;
  }

  // Evaluate start position + every resulting position (N + 1 positions)
  const positions: string[] = [
    parsed.startFen,
    ...parsed.frames.map((f) => f.fenAfter),
  ];
  const evals: PositionEval[] = [];
  const totalPlies = positions.length;

  for (let i = 0; i < positions.length; i += 1) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const ev = await stockfishEngine.analyzePositionMultiPv(
      positions[i],
      depth,
      2,
      signal
    );
    evals.push(ev);
    onProgress?.({
      currentPly: i + 1,
      totalPlies,
      percent: Math.round(((i + 1) / totalPlies) * 100),
    });
  }

  const report = buildGameReviewReport(parsed, evals, depth);
  reviewCache.set(cacheKey, report);
  return report;
}

export interface ExplorationStep {
  fenBefore: string;
  fenAfter: string;
  uci: string;
  san: string;
  from: string;
  to: string;
  side: 'w' | 'b';
  moveNumber: number;
  classification: MoveClassification;
  evalBefore: PositionEval;
  evalAfter: PositionEval;
  bestMoveUci: string;
  bestMoveSan: string;
  pvSan: string[];
  refutationPvSan: string[];
  headline: string;
  reason: string;
  pvDisplay: string;
}

export async function evaluateSingleExplorationMove(params: {
  fenBefore: string;
  uciMove: string;
  evalBefore?: PositionEval | null;
  depth?: number;
  signal?: AbortSignal;
}): Promise<ExplorationStep> {
  const {
    fenBefore,
    uciMove,
    evalBefore: providedEvalBefore,
    depth = 11,
    signal,
  } = params;

  const chess = safeCreateChess(fenBefore);
  const moveNumber = chess.moveNumber();
  const moveRes = chess.move({
    from: uciMove.slice(0, 2),
    to: uciMove.slice(2, 4),
    promotion: uciMove.length > 4 ? uciMove[4] : undefined,
  });
  if (!moveRes) {
    throw new Error('Некорректный ход для анализа.');
  }

  const fenAfter = chess.fen();
  const evalBefore =
    providedEvalBefore ??
    (await stockfishEngine.analyzePositionMultiPv(fenBefore, depth, 2, signal));

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const evalAfter = await stockfishEngine.analyzePositionMultiPv(
    fenAfter,
    depth,
    2,
    signal
  );

  const { classification } = classifyMove({
    ply: 20, // treat exploration moves as middlegame/non-opening-book by default
    side: moveRes.color,
    fenBefore,
    fenAfter,
    playedUci: uciMove,
    toSquare: moveRes.to,
    evalBefore,
    evalAfter,
  });

  const bestMoveSan = uciToSanSafe(fenBefore, evalBefore.bestMoveUci);
  const pvSan = pvUciToSan(fenBefore, evalBefore.pvUci, 6);
  const refutationPvSan = pvUciToSan(fenAfter, evalAfter.pvUci, 6);
  const sacrificedPiece =
    classification === 'brilliant'
      ? getGenuineSacrificedPiece(fenBefore, fenAfter, moveRes.to, moveRes.color)
      : null;

  const tactical = analyzeTacticalMove({
    moveNumber,
    side: moveRes.color,
    san: moveRes.san,
    from: moveRes.from,
    to: moveRes.to,
    fenBefore,
    fenAfter,
    bestMoveSan,
    playedRefutationPvSan: refutationPvSan,
    bestPvSan: pvSan,
    evalBeforeWhiteCp: evalBefore.evalCpWhite,
    evalAfterWhiteCp: evalAfter.evalCpWhite,
    mateBeforeWhite: evalBefore.mateWhite,
    mateAfterWhite: evalAfter.mateWhite,
    classification,
    sacrificedPiece,
  });

  return {
    fenBefore,
    fenAfter,
    uci: uciMove,
    san: moveRes.san,
    from: moveRes.from,
    to: moveRes.to,
    side: moveRes.color,
    moveNumber,
    classification,
    evalBefore,
    evalAfter,
    bestMoveUci: evalBefore.bestMoveUci,
    bestMoveSan,
    pvSan,
    refutationPvSan,
    headline: tactical.headline,
    reason: tactical.reason,
    pvDisplay: tactical.pvDisplay,
  };
}

export async function fetchLichessGamePgnById(
  gameId: string,
  signal?: AbortSignal
): Promise<string> {
  const res = await fetch(
    `/api/games/lichess-pgn?id=${encodeURIComponent(gameId)}`,
    { signal }
  );
  const data = (await res.json()) as { pgn?: string; error?: string };
  if (!res.ok || !data.pgn) {
    throw new Error(data.error || 'Не удалось загрузить PGN партии с Lichess.');
  }
  return data.pgn;
}
