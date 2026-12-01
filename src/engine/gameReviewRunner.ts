import { safeCreateChess } from './chessUtils';
import {
  buildGameReviewReport,
  classifyMove,
  formatEvalLabel,
  parseReviewPgn,
  pvUciToSan,
  uciToSanSafe,
  type EngineLine,
  type GameReviewReport,
  type MoveClassification,
  type ParsedPgnGame,
  type PositionEval,
} from './gameReviewEngine';
import { detectGenuineSacrifice } from './see';
import { stockfishEngine, StockfishReviewPool } from './stockfishWorker';
import { analyzeTacticalMove, formatPvDisplay } from './tacticalExplainer';

export type ReviewSpeedPreset = 'fast' | 'standard' | 'deep';

export const REVIEW_DEPTH_BY_PRESET: Record<ReviewSpeedPreset, number> = {
  fast: 12,
  standard: 15,
  deep: 18,
};

export const REVIEW_MOVETIME_BY_PRESET: Record<ReviewSpeedPreset, number> = {
  fast: 120,
  standard: 280,
  deep: 650,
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
  movetimeMs?: number;
  onProgress?: (progress: ReviewProgress) => void;
  signal?: AbortSignal;
}): Promise<GameReviewReport> {
  const {
    pgnOrMoves,
    preset = 'standard',
    depth = REVIEW_DEPTH_BY_PRESET[preset],
    movetimeMs = REVIEW_MOVETIME_BY_PRESET[preset],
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
  const evals: PositionEval[] = new Array<PositionEval>(positions.length);
  const totalPlies = positions.length;

  const pool = new StockfishReviewPool();
  try {
    await pool.init(signal);

    let nextIdx = 0;
    let completedCount = 0;
    const multiPvForBatch = 2;

    const runBatchWorker = async (workerIdx: number) => {
      while (true) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const idx = nextIdx;
        nextIdx += 1;
        if (idx >= positions.length) break;

        evals[idx] = await pool.analyzeOnWorker(
          workerIdx,
          positions[idx],
          depth,
          multiPvForBatch,
          signal,
          movetimeMs
        );
        completedCount += 1;
        onProgress?.({
          currentPly: completedCount,
          totalPlies,
          percent: Math.min(99, Math.round((completedCount / totalPlies) * 98)),
        });
      }
    };

    await Promise.all(
      Array.from({ length: pool.size }, (_, wIdx) => runBatchWorker(wIdx))
    );

    // Adaptive Tactical Re-Verification in standard / deep presets
    if (preset !== 'fast' && depth >= 14) {
      const recheckIndices = new Set<number>();
      for (let i = 0; i < parsed.frames.length; i += 1) {
        const frame = parsed.frames[i];
        const evalBefore = evals[i];
        const evalAfter = evals[i + 1];
        if (!evalBefore || !evalAfter) continue;

        const deltaCp = Math.abs(evalAfter.evalCpWhite - evalBefore.evalCpWhite);
        let isCandidateSac = false;
        try {
          const chess = safeCreateChess(frame.fenBefore);
          const m = chess.move({
            from: frame.from,
            to: frame.to,
            promotion: frame.uci.length > 4 ? frame.uci[4] : undefined,
          });
          if (m) {
            isCandidateSac = detectGenuineSacrifice(
              frame.fenBefore,
              frame.fenAfter,
              {
                from: m.from,
                to: m.to,
                piece: m.piece,
                captured: m.captured,
              }
            ).isSacrifice;
          }
        } catch {
          isCandidateSac = false;
        }

        if (isCandidateSac || (depth <= 15 && deltaCp >= 200)) {
          recheckIndices.add(i);
          recheckIndices.add(i + 1);
        }
      }

      const adaptiveDepth = Math.min(20, depth + 2);
      const adaptiveMovetime = Math.min(900, Math.round(movetimeMs * 1.8));
      const indicesToRecheck = Array.from(recheckIndices).slice(0, 12);
      let nextRecheckIdx = 0;

      const runRecheckWorker = async (workerIdx: number) => {
        while (true) {
          if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          const idx = nextRecheckIdx;
          nextRecheckIdx += 1;
          if (idx >= indicesToRecheck.length) break;

          const posIdx = indicesToRecheck[idx];
          evals[posIdx] = await pool.analyzeOnWorker(
            workerIdx,
            positions[posIdx],
            adaptiveDepth,
            3,
            signal,
            adaptiveMovetime
          );
        }
      };

      if (indicesToRecheck.length > 0) {
        await Promise.all(
          Array.from(
            { length: Math.min(pool.size, indicesToRecheck.length) },
            (_, wIdx) => runRecheckWorker(wIdx)
          )
        );
      }
    }
  } finally {
    pool.dispose();
  }

  onProgress?.({
    currentPly: totalPlies,
    totalPlies,
    percent: 100,
  });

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
    depth = 14,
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
    (await stockfishEngine.analyzePositionMultiPv(
      fenBefore,
      depth,
      3,
      signal,
      280
    ));

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const evalAfter = await stockfishEngine.analyzePositionMultiPv(
    fenAfter,
    depth,
    3,
    signal,
    280
  );

  const { classification, sacrificeInfo } = classifyMove({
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
    sacrificedPiece: sacrificeInfo?.pieceType ?? null,
    sacrificeInfo: sacrificeInfo ?? null,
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

export interface FormattedEngineLine {
  pvIndex: number;
  evalCpWhite: number;
  mateWhite: number | null;
  evalLabel: string;
  firstMoveUci: string;
  firstMoveSan: string;
  pvDisplay: string;
}

const topLinesCache = new Map<
  string,
  { depth: number; lines: FormattedEngineLine[] }
>();

function formatEngineLines(
  fen: string,
  rawLines: EngineLine[]
): FormattedEngineLine[] {
  return rawLines.slice(0, 3).map((line) => {
    const pvSan = pvUciToSan(fen, line.pvUci, 6);
    const firstMoveSan =
      pvSan[0] ?? uciToSanSafe(fen, line.firstMoveUci || line.pvUci[0] || '');
    return {
      pvIndex: line.pvIndex,
      evalCpWhite: line.evalCpWhite,
      mateWhite: line.mateWhite,
      evalLabel: formatEvalLabel(line.evalCpWhite, line.mateWhite),
      firstMoveUci: line.firstMoveUci || line.pvUci[0] || '',
      firstMoveSan,
      pvDisplay: formatPvDisplay(fen, pvSan, 6),
    };
  });
}

export async function evaluatePositionTopLines(
  fen: string,
  depth = 14,
  signal?: AbortSignal
): Promise<FormattedEngineLine[]> {
  const cacheKey = `${depth}::${fen}`;
  const cached = topLinesCache.get(cacheKey);
  if (cached) return cached.lines;

  const ev = await stockfishEngine.analyzePositionMultiPv(fen, depth, 3, signal);
  const rawLines =
    ev.lines && ev.lines.length > 0
      ? ev.lines
      : ev.pvUci.length > 0
        ? [
            {
              pvIndex: 1,
              evalCpWhite: ev.evalCpWhite,
              mateWhite: ev.mateWhite,
              pvUci: ev.pvUci,
              firstMoveUci: ev.bestMoveUci,
            },
          ]
        : [];

  const formatted = formatEngineLines(fen, rawLines);

  if (!signal?.aborted) {
    topLinesCache.set(cacheKey, { depth, lines: formatted });
  }
  return formatted;
}

export interface StreamedTopLinesUpdate {
  depth: number;
  lines: FormattedEngineLine[];
}

export async function streamPositionTopLines(
  fen: string,
  options: {
    maxDepth?: number;
    maxTimeMs?: number;
    signal?: AbortSignal;
    onUpdate: (update: StreamedTopLinesUpdate) => void;
  }
): Promise<StreamedTopLinesUpdate | null> {
  const { maxDepth = 22, maxTimeMs = 4500, signal, onUpdate } = options;
  const cacheKey = `stream::${maxDepth}::${fen}`;
  const cached = topLinesCache.get(cacheKey);
  if (cached) {
    onUpdate(cached);
    return cached;
  }

  let latestUpdate: StreamedTopLinesUpdate | null = null;
  const finalRaw = await stockfishEngine.streamPositionTopLines(fen, {
    maxDepth,
    maxTimeMs,
    multiPv: 3,
    signal,
    onUpdate: ({ depth, lines }) => {
      const formatted = formatEngineLines(fen, lines);
      latestUpdate = { depth, lines: formatted };
      onUpdate(latestUpdate);
    },
  });

  if (!signal?.aborted && latestUpdate) {
    topLinesCache.set(cacheKey, latestUpdate);
    return latestUpdate;
  }
  if (!signal?.aborted && finalRaw.length > 0) {
    const formatted = formatEngineLines(fen, finalRaw);
    const fallbackUpdate = { depth: maxDepth, lines: formatted };
    topLinesCache.set(cacheKey, fallbackUpdate);
    return fallbackUpdate;
  }
  return latestUpdate;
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
