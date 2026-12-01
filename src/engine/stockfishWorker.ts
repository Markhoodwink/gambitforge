import { Chess } from 'chess.js';
import { getNodeById } from '../data/openingsRegistry';
import { safeCreateChess } from './chessUtils';
import type { EngineLine, PositionEval } from './gameReviewEngine';
import { normalizeFen, toUci } from './openingGraph';
import {
  pickWeightedBookMove,
  type SparringBookMove,
  type SparringFocus,
} from './sparringEngine';
import type { ProgressMap } from '../types/opening';

export interface StockfishEvalResult {
  bestMoveUci: string;
  bestMoveSan: string;
  /** Normalized to White's perspective in centipawns */
  scoreCp: number;
  /** Normalized to White's perspective (positive = White mates) */
  mateIn: number | null;
  pv: string[];
}

export interface MultiPvCandidate {
  moveUci: string;
  moveSan: string;
  /** Normalized to White's perspective in centipawns */
  scoreCp: number;
  mateIn: number | null;
}

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'fallback';

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

function uciToSan(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return uci;
  const chess = new Chess(fen);
  try {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return move ? move.san : uci;
  } catch {
    return uci;
  }
}

function staticEvalWhiteCp(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -10000 : 10000;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  const centerSquares = new Set(['d4', 'e4', 'd5', 'e5']);

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const sq = board[r][c];
      if (!sq) continue;
      const base = PIECE_VALUES[sq.type] ?? 0;
      const bonus = centerSquares.has(sq.square) ? 18 : 0;
      score += sq.color === 'w' ? base + bonus : -(base + bonus);
    }
  }
  return score;
}

export function evaluatePositionFallback(fen: string): StockfishEvalResult {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    return {
      bestMoveUci: '',
      bestMoveSan: '',
      scoreCp: staticEvalWhiteCp(chess),
      mateIn: chess.isCheckmate() ? (chess.turn() === 'w' ? -1 : 1) : null,
      pv: [],
    };
  }

  const isWhite = chess.turn() === 'w';
  let bestMove = moves[0];
  let bestScore = isWhite ? -Infinity : Infinity;

  for (const m of moves) {
    chess.move(m);
    const evalCp = staticEvalWhiteCp(chess);
    chess.undo();
    if (isWhite ? evalCp > bestScore : evalCp < bestScore) {
      bestScore = evalCp;
      bestMove = m;
    }
  }

  const bestUci = toUci(bestMove);
  return {
    bestMoveUci: bestUci,
    bestMoveSan: bestMove.san,
    scoreCp: Number.isFinite(bestScore) ? bestScore : 0,
    mateIn: null,
    pv: [bestUci],
  };
}

export function getMultiPvFallback(
  fen: string,
  multiPv = 4
): MultiPvCandidate[] {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  const isWhite = chess.turn() === 'w';

  const scored: MultiPvCandidate[] = moves.map((m) => {
    chess.move(m);
    const scoreCp = staticEvalWhiteCp(chess);
    chess.undo();
    return {
      moveUci: toUci(m),
      moveSan: m.san,
      scoreCp,
      mateIn: null,
    };
  });

  scored.sort((a, b) => (isWhite ? b.scoreCp - a.scoreCp : a.scoreCp - b.scoreCp));
  return scored.slice(0, multiPv);
}

function buildMultiPvFallbackEval(fen: string, multiPv: number): PositionEval {
  const cands = getMultiPvFallback(fen, multiPv);
  const top = cands[0];
  const second = cands[1];
  const lines: EngineLine[] = cands.map((c, idx) => ({
    pvIndex: idx + 1,
    evalCpWhite: c.scoreCp,
    mateWhite: c.mateIn,
    pvUci: c.moveUci ? [c.moveUci] : [],
    firstMoveUci: c.moveUci,
  }));
  return {
    bestMoveUci: top?.moveUci ?? '',
    evalCpWhite: top?.scoreCp ?? 0,
    mateWhite: top?.mateIn ?? null,
    pvUci: top?.moveUci ? [top.moveUci] : [],
    secondBestCpWhite: second?.scoreCp,
    secondBestMateWhite: second?.mateIn ?? null,
    lines,
  };
}

interface ParsedUciInfo {
  depth: number | null;
  pvIndex: number;
  evalCpWhite: number;
  mateWhite: number | null;
  pvUci: string[];
  isBound: boolean;
}

function parseUciInfoLine(line: string, sign: number): ParsedUciInfo | null {
  if (!line.startsWith('info ') || !line.includes(' score ')) return null;
  const pvIdxMatch = /\bmultipv (\d+)/.exec(line);
  const pvIndex = pvIdxMatch ? Number(pvIdxMatch[1]) : 1;
  const depthMatch = /\bdepth (\d+)/.exec(line);
  const depth = depthMatch ? Number(depthMatch[1]) : null;
  const cpMatch = /\bscore cp (-?\d+)/.exec(line);
  const mateMatch = /\bscore mate (-?\d+)/.exec(line);
  const pvMatch = /\bpv (.+)$/.exec(line);
  const pvUci = pvMatch ? pvMatch[1].trim().split(/\s+/) : [];
  if (pvUci.length === 0) return null;

  let evalCpWhite = 0;
  let mateWhite: number | null = null;
  if (cpMatch) {
    evalCpWhite = Number(cpMatch[1]) * sign;
  } else if (mateMatch) {
    mateWhite = Number(mateMatch[1]) * sign;
    evalCpWhite =
      mateWhite > 0
        ? 10000 - Math.abs(mateWhite) * 10
        : -10000 + Math.abs(mateWhite) * 10;
  } else {
    return null;
  }

  const isBound = /\b(upperbound|lowerbound)\b/.test(line);
  return { depth, pvIndex, evalCpWhite, mateWhite, pvUci, isBound };
}

function resolveStockfishWorkerUrl(): string {
  const baseUrl = import.meta.env.BASE_URL || './';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL(
    `${normalizedBase}stockfish/stockfish-19-lite-single.js`,
    document.baseURI
  ).href;
}

export interface StreamTopLinesUpdate {
  depth: number;
  lines: EngineLine[];
}

class StockfishEngine {
  private worker: Worker | null = null;
  private status: EngineStatus = 'idle';
  private initPromise: Promise<EngineStatus> | null = null;
  private lineListeners: Array<(line: string) => void> = [];
  private commandQueue: Promise<unknown> = Promise.resolve();

  getStatus(): EngineStatus {
    return this.status;
  }

  private emitLine(line: string): void {
    for (const listener of [...this.lineListeners]) {
      listener(line);
    }
  }

  private waitForLine(
    predicate: (line: string) => boolean,
    timeoutMs = 8000,
    signal?: AbortSignal,
    stopOnAbort = false
  ): Promise<string[]> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      const collected: string[] = [];
      let settled = false;
      let abortStopSent = false;
      let abortGraceTimer: number | null = null;

      const cleanup = () => {
        window.clearTimeout(timer);
        if (abortGraceTimer !== null) {
          window.clearTimeout(abortGraceTimer);
        }
        signal?.removeEventListener('abort', onAbort);
        this.lineListeners = this.lineListeners.filter((l) => l !== onLine);
      };

      const finishReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const onAbort = () => {
        if (settled) return;
        if (stopOnAbort && this.worker && !abortStopSent) {
          abortStopSent = true;
          this.worker.postMessage('stop');
          abortGraceTimer = window.setTimeout(() => {
            finishReject(new DOMException('Aborted', 'AbortError'));
          }, 800);
        } else {
          finishReject(new DOMException('Aborted', 'AbortError'));
        }
      };

      const timer = window.setTimeout(() => {
        finishReject(new Error('Stockfish response timeout'));
      }, timeoutMs);

      const onLine = (line: string) => {
        collected.push(line);
        if (predicate(line)) {
          if (settled) return;
          settled = true;
          cleanup();
          if (abortStopSent || signal?.aborted) {
            reject(new DOMException('Aborted', 'AbortError'));
          } else {
            resolve(collected);
          }
        }
      };

      signal?.addEventListener('abort', onAbort, { once: true });
      this.lineListeners.push(onLine);
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.commandQueue.then(task, task);
    this.commandQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async init(): Promise<EngineStatus> {
    if (this.status === 'ready' || this.status === 'fallback') {
      return this.status;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      this.status = 'fallback';
      return this.status;
    }

    this.status = 'initializing';
    this.initPromise = (async () => {
      try {
        const worker = new Worker(resolveStockfishWorkerUrl());
        this.worker = worker;

        worker.onmessage = (e: MessageEvent<unknown>) => {
          if (typeof e.data === 'string') {
            this.emitLine(e.data);
          }
        };

        worker.onerror = () => {
          this.status = 'fallback';
        };

        const uciWait = this.waitForLine((l) => l.trim() === 'uciok', 6000);
        worker.postMessage('uci');
        await uciWait;

        const readyWait = this.waitForLine((l) => l.trim() === 'readyok', 6000);
        worker.postMessage('isready');
        await readyWait;

        this.status = 'ready';
        return this.status;
      } catch {
        this.worker?.terminate();
        this.worker = null;
        this.status = 'fallback';
        return this.status;
      }
    })();

    return this.initPromise;
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.lineListeners = [];
    this.status = 'idle';
    this.initPromise = null;
  }

  async evaluatePosition(
    fen: string,
    depth = 10
  ): Promise<StockfishEvalResult> {
    const status = await this.init();
    if (status !== 'ready' || !this.worker) {
      return evaluatePositionFallback(fen);
    }

    return this.enqueue(async () => {
      if (!this.worker) return evaluatePositionFallback(fen);
      const chess = new Chess(fen);
      const sign = chess.turn() === 'w' ? 1 : -1;

      const waitPromise = this.waitForLine(
        (l) => l.startsWith('bestmove '),
        10000
      );
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
      const lines = await waitPromise;

      let bestMoveUci = '';
      let scoreCp = 0;
      let mateIn: number | null = null;
      let pv: string[] = [];

      for (const line of lines) {
        if (line.startsWith('info ') && line.includes(' score ')) {
          const cpMatch = /\bscore cp (-?\d+)/.exec(line);
          const mateMatch = /\bscore mate (-?\d+)/.exec(line);
          const pvMatch = /\bpv (.+)$/.exec(line);

          if (cpMatch) {
            scoreCp = Number(cpMatch[1]) * sign;
            mateIn = null;
          } else if (mateMatch) {
            const rawMate = Number(mateMatch[1]) * sign;
            mateIn = rawMate;
            scoreCp =
              rawMate > 0
                ? 10000 - Math.abs(rawMate) * 10
                : -10000 + Math.abs(rawMate) * 10;
          }
          if (pvMatch) {
            pv = pvMatch[1].trim().split(/\s+/);
          }
        } else if (line.startsWith('bestmove ')) {
          const parts = line.trim().split(/\s+/);
          bestMoveUci = parts[1] ?? '';
        }
      }

      if (!bestMoveUci || bestMoveUci === '(none)') {
        return evaluatePositionFallback(fen);
      }

      return {
        bestMoveUci,
        bestMoveSan: uciToSan(fen, bestMoveUci),
        scoreCp,
        mateIn,
        pv,
      };
    }).catch(() => evaluatePositionFallback(fen));
  }

  async getMultiPvCandidates(
    fen: string,
    depth = 8,
    multiPv = 5
  ): Promise<MultiPvCandidate[]> {
    const status = await this.init();
    if (status !== 'ready' || !this.worker) {
      return getMultiPvFallback(fen, multiPv);
    }

    return this.enqueue(async () => {
      if (!this.worker) return getMultiPvFallback(fen, multiPv);
      const chess = new Chess(fen);
      const isWhite = chess.turn() === 'w';
      const sign = isWhite ? 1 : -1;

      this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
      const waitPromise = this.waitForLine(
        (l) => l.startsWith('bestmove '),
        10000
      );
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
      const lines = await waitPromise;
      this.worker.postMessage('setoption name MultiPV value 1');

      const latestByPv = new Map<number, MultiPvCandidate>();
      for (const line of lines) {
        if (!line.startsWith('info ') || !line.includes(' score ')) continue;
        const pvIdxMatch = /\bmultipv (\d+)/.exec(line);
        const pvIdx = pvIdxMatch ? Number(pvIdxMatch[1]) : 1;
        const cpMatch = /\bscore cp (-?\d+)/.exec(line);
        const mateMatch = /\bscore mate (-?\d+)/.exec(line);
        const pvMatch = /\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
        if (!pvMatch) continue;

        const moveUci = pvMatch[1];
        let scoreCp = 0;
        let mateIn: number | null = null;
        if (cpMatch) {
          scoreCp = Number(cpMatch[1]) * sign;
        } else if (mateMatch) {
          mateIn = Number(mateMatch[1]) * sign;
          scoreCp = mateIn > 0 ? 10000 : -10000;
        }

        latestByPv.set(pvIdx, {
          moveUci,
          moveSan: uciToSan(fen, moveUci),
          scoreCp,
          mateIn,
        });
      }

      const list = Array.from(latestByPv.values());
      if (list.length === 0) return getMultiPvFallback(fen, multiPv);
      list.sort((a, b) => (isWhite ? b.scoreCp - a.scoreCp : a.scoreCp - b.scoreCp));
      return list;
    }).catch(() => getMultiPvFallback(fen, multiPv));
  }

  async analyzePositionMultiPv(
    fen: string,
    depth = 12,
    multiPv = 2,
    signal?: AbortSignal,
    movetimeMs?: number
  ): Promise<PositionEval> {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const chess = safeCreateChess(fen);
    if (chess.isGameOver()) {
      const mateWhite = chess.isCheckmate()
        ? chess.turn() === 'w'
          ? -1
          : 1
        : null;
      return {
        bestMoveUci: '',
        evalCpWhite: mateWhite ? (mateWhite > 0 ? 10000 : -10000) : 0,
        mateWhite,
        pvUci: [],
      };
    }

    const legalMovesCount = chess.moves().length;
    const isTrivialForced = legalMovesCount === 1;
    const effectiveDepth = isTrivialForced ? Math.min(depth, 8) : depth;
    const effectiveMultiPv = isTrivialForced
      ? 1
      : Math.max(1, Math.min(multiPv, legalMovesCount));
    const effectiveMovetimeMs = isTrivialForced
      ? Math.min(movetimeMs ?? 40, 40)
      : movetimeMs;

    const status = await this.init();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (status !== 'ready' || !this.worker) {
      return buildMultiPvFallbackEval(fen, effectiveMultiPv);
    }

    return this.enqueue(async () => {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (!this.worker) return buildMultiPvFallbackEval(fen, effectiveMultiPv);

      const isWhite = chess.turn() === 'w';
      const sign = isWhite ? 1 : -1;

      this.worker.postMessage(
        `setoption name MultiPV value ${effectiveMultiPv}`
      );
      const waitTimeout = Math.max(
        10000,
        (effectiveMovetimeMs ?? 5000) + 5000
      );
      const waitPromise = this.waitForLine(
        (l) => l.startsWith('bestmove '),
        waitTimeout,
        signal,
        true
      );
      this.worker.postMessage(`position fen ${chess.fen()}`);
      const goCmd =
        effectiveMovetimeMs && effectiveMovetimeMs > 0
          ? `go depth ${effectiveDepth} movetime ${Math.round(effectiveMovetimeMs)}`
          : `go depth ${effectiveDepth}`;
      this.worker.postMessage(goCmd);

      let lines: string[];
      try {
        lines = await waitPromise;
      } finally {
        this.worker?.postMessage('setoption name MultiPV value 1');
      }

      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const latestByPv = new Map<
        number,
        { evalCpWhite: number; mateWhite: number | null; pvUci: string[] }
      >();

      for (const line of lines) {
        const parsed = parseUciInfoLine(line, sign);
        if (!parsed) continue;
        if (parsed.isBound && latestByPv.has(parsed.pvIndex)) continue;
        latestByPv.set(parsed.pvIndex, {
          evalCpWhite: parsed.evalCpWhite,
          mateWhite: parsed.mateWhite,
          pvUci: parsed.pvUci,
        });
      }

      const pv1 = latestByPv.get(1);
      if (!pv1) return buildMultiPvFallbackEval(fen, effectiveMultiPv);
      const pv2 = latestByPv.get(2);
      const sortedLines: EngineLine[] = Array.from(latestByPv.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([pvIndex, info]) => ({
          pvIndex,
          evalCpWhite: info.evalCpWhite,
          mateWhite: info.mateWhite,
          pvUci: info.pvUci,
          firstMoveUci: info.pvUci[0] ?? '',
        }));

      return {
        bestMoveUci: pv1.pvUci[0] ?? '',
        evalCpWhite: pv1.evalCpWhite,
        mateWhite: pv1.mateWhite,
        pvUci: pv1.pvUci,
        secondBestCpWhite: pv2?.evalCpWhite,
        secondBestMateWhite: pv2?.mateWhite ?? null,
        lines: sortedLines,
      };
    }).catch((err) => {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      return buildMultiPvFallbackEval(fen, effectiveMultiPv);
    });
  }

  async streamPositionTopLines(
    fen: string,
    options: {
      maxDepth?: number;
      maxTimeMs?: number;
      multiPv?: number;
      signal?: AbortSignal;
      onUpdate: (update: StreamTopLinesUpdate) => void;
    }
  ): Promise<EngineLine[]> {
    const {
      maxDepth = 22,
      maxTimeMs = 4500,
      multiPv = 3,
      signal,
      onUpdate,
    } = options;

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const chess = safeCreateChess(fen);
    if (chess.isGameOver()) {
      return [];
    }

    const legalMovesCount = chess.moves().length;
    const effectiveMultiPv = Math.max(1, Math.min(multiPv, legalMovesCount));

    const status = await this.init();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (status !== 'ready' || !this.worker) {
      const fb = buildMultiPvFallbackEval(fen, effectiveMultiPv).lines ?? [];
      onUpdate({ depth: 1, lines: fb });
      return fb;
    }

    return this.enqueue(async () => {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (!this.worker) {
        const fb = buildMultiPvFallbackEval(fen, effectiveMultiPv).lines ?? [];
        onUpdate({ depth: 1, lines: fb });
        return fb;
      }

      const isWhite = chess.turn() === 'w';
      const sign = isWhite ? 1 : -1;

      const byDepth = new Map<number, Map<number, EngineLine>>();
      const latestByPv = new Map<number, EngineLine>();
      let lastEmittedDepth = 0;
      let highestDepthSeen = 0;

      const toSortedLines = (map: Map<number, EngineLine>): EngineLine[] =>
        Array.from(map.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, line]) => line);

      const streamListener = (rawLine: string) => {
        if (signal?.aborted) return;
        const parsed = parseUciInfoLine(rawLine, sign);
        if (!parsed) return;

        const engineLine: EngineLine = {
          pvIndex: parsed.pvIndex,
          evalCpWhite: parsed.evalCpWhite,
          mateWhite: parsed.mateWhite,
          pvUci: parsed.pvUci,
          firstMoveUci: parsed.pvUci[0] ?? '',
        };

        if (!parsed.isBound || !latestByPv.has(parsed.pvIndex)) {
          latestByPv.set(parsed.pvIndex, engineLine);
        }

        if (parsed.depth !== null && !parsed.isBound) {
          highestDepthSeen = Math.max(highestDepthSeen, parsed.depth);
          let depthMap = byDepth.get(parsed.depth);
          if (!depthMap) {
            depthMap = new Map<number, EngineLine>();
            byDepth.set(parsed.depth, depthMap);
          }
          depthMap.set(parsed.pvIndex, engineLine);

          const isTargetStep =
            parsed.depth >= 10 &&
            (parsed.depth % 2 === 0 || parsed.depth === maxDepth);
          if (
            isTargetStep &&
            parsed.depth > lastEmittedDepth &&
            depthMap.size >= effectiveMultiPv
          ) {
            lastEmittedDepth = parsed.depth;
            onUpdate({
              depth: parsed.depth,
              lines: toSortedLines(depthMap),
            });
          }
        }
      };

      this.lineListeners.push(streamListener);
      this.worker.postMessage(
        `setoption name MultiPV value ${effectiveMultiPv}`
      );
      const waitPromise = this.waitForLine(
        (l) => l.startsWith('bestmove '),
        maxTimeMs + 3000,
        signal,
        true
      );
      this.worker.postMessage(`position fen ${chess.fen()}`);
      this.worker.postMessage(`go depth ${maxDepth} movetime ${maxTimeMs}`);

      try {
        await waitPromise;
      } finally {
        this.lineListeners = this.lineListeners.filter(
          (l) => l !== streamListener
        );
        this.worker?.postMessage('setoption name MultiPV value 1');
      }

      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const finalLines = toSortedLines(latestByPv);
      if (finalLines.length > 0 && highestDepthSeen > lastEmittedDepth) {
        onUpdate({
          depth: Math.max(lastEmittedDepth, highestDepthSeen),
          lines: finalLines,
        });
      }
      return finalLines;
    }).catch((err) => {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      return buildMultiPvFallbackEval(fen, effectiveMultiPv).lines ?? [];
    });
  }

  async getOpponentMove(
    fen: string,
    style: 'book_only' | 'deviate',
    options?: {
      progress?: ProgressMap;
      focus?: SparringFocus;
      alreadyDeviated?: boolean;
      deviationProbability?: number;
      bookMoves?: SparringBookMove[];
      allowDeviation?: boolean;
      plyIndex?: number;
      minDeviationPly?: number;
    }
  ): Promise<{
    san: string;
    uci: string;
    isBook: boolean;
    isDeviation: boolean;
  }> {
    const chess = new Chess(fen);
    const isWhiteTurn = chess.turn() === 'w';
    const moveNumber = chess.moveNumber();
    const bookMoves: SparringBookMove[] =
      options?.bookMoves ??
      (getNodeById(normalizeFen(fen))?.opponentReplies ?? []).map((r) => ({
        san: r.san,
        uci: r.uci,
        weight: r.weight,
        branchIds: [],
        nextNodeId: r.nextNodeId,
      }));

    const pastMinPly =
      options?.plyIndex === undefined ||
      options?.minDeviationPly === undefined ||
      options.plyIndex >= options.minDeviationPly;

    const shouldTryDeviate =
      style === 'deviate' &&
      options?.allowDeviation !== false &&
      !options?.alreadyDeviated &&
      bookMoves.length > 0 &&
      pastMinPly &&
      moveNumber >= 3 &&
      moveNumber <= 8 &&
      Math.random() < (options?.deviationProbability ?? 0.22);

    if (bookMoves.length > 0 && !shouldTryDeviate) {
      const picked = pickWeightedBookMove(
        bookMoves,
        options?.progress ?? {},
        options?.focus ?? 'all'
      );
      if (picked) {
        return {
          san: picked.san,
          uci: picked.uci,
          isBook: true,
          isDeviation: false,
        };
      }
    }

    // Off-book or intentional club-level deviation
    const candidates = await this.getMultiPvCandidates(fen, 8, 5);
    const markAsDeviation =
      style === 'deviate' &&
      options?.allowDeviation !== false &&
      !options?.alreadyDeviated &&
      bookMoves.length > 0;

    if (candidates.length > 0) {
      const best = candidates[0];
      const bookSans = new Set(bookMoves.map((r) => r.san));

      if (markAsDeviation) {
        // Pick a realistic 1500-2000 inaccuracy (-60 to -180 cp from the engine's perspective)
        const plausible = candidates.find((c) => {
          if (bookSans.has(c.moveSan)) return false;
          const opponentLoss = isWhiteTurn
            ? best.scoreCp - c.scoreCp
            : c.scoreCp - best.scoreCp;
          return opponentLoss >= 60 && opponentLoss <= 180;
        });

        const fallbackNonBook =
          plausible ??
          candidates.find((c) => {
            if (bookSans.has(c.moveSan)) return false;
            const opponentLoss = isWhiteTurn
              ? best.scoreCp - c.scoreCp
              : c.scoreCp - best.scoreCp;
            return opponentLoss <= 220;
          }) ??
          candidates.find((c) => !bookSans.has(c.moveSan));

        if (fallbackNonBook) {
          return {
            san: fallbackNonBook.moveSan,
            uci: fallbackNonBook.moveUci,
            isBook: false,
            isDeviation: true,
          };
        }
      }

      const bestIsBook = bookSans.has(best.moveSan);
      return {
        san: best.moveSan,
        uci: best.moveUci,
        isBook: bestIsBook,
        isDeviation: markAsDeviation && !bestIsBook,
      };
    }

    const fallbackEval = evaluatePositionFallback(fen);
    return {
      san: fallbackEval.bestMoveSan,
      uci: fallbackEval.bestMoveUci,
      isBook: false,
      isDeviation: markAsDeviation,
    };
  }
}

export const stockfishEngine = new StockfishEngine();

/**
 * Pooled parallel Stockfish WASM workers for fast batch Game Review.
 * Automatically terminates extra workers on dispose() and falls back cleanly to 1 worker.
 */
export class StockfishReviewPool {
  private workers: StockfishEngine[] = [];
  private dedicatedWorkers: StockfishEngine[] = [];

  get size(): number {
    return Math.max(1, this.workers.length);
  }

  async init(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      this.workers = [stockfishEngine];
      return;
    }

    const hwConcurrency =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 4;
    const desiredSize = Math.min(
      4,
      Math.max(2, Math.floor(hwConcurrency / 2))
    );

    const spawned = Array.from(
      { length: desiredSize },
      () => new StockfishEngine()
    );
    this.dedicatedWorkers = spawned;

    const statuses = await Promise.all(
      spawned.map((w) => w.init().catch(() => 'fallback' as const))
    );

    if (signal?.aborted) {
      this.dispose();
      throw new DOMException('Aborted', 'AbortError');
    }

    const readyWorkers: StockfishEngine[] = [];
    for (let i = 0; i < spawned.length; i += 1) {
      if (statuses[i] === 'ready') {
        readyWorkers.push(spawned[i]);
      } else {
        spawned[i].terminate();
      }
    }

    if (readyWorkers.length > 0) {
      this.workers = readyWorkers;
      this.dedicatedWorkers = readyWorkers;
    } else {
      this.dedicatedWorkers = [];
      this.workers = [stockfishEngine];
    }
  }

  async analyzeOnWorker(
    workerIdx: number,
    fen: string,
    depth: number,
    multiPv: number,
    signal?: AbortSignal,
    movetimeMs?: number
  ): Promise<PositionEval> {
    const engine = this.workers[workerIdx % this.size] ?? stockfishEngine;
    return engine.analyzePositionMultiPv(
      fen,
      depth,
      multiPv,
      signal,
      movetimeMs
    );
  }

  dispose(): void {
    for (const w of this.dedicatedWorkers) {
      w.terminate();
    }
    this.dedicatedWorkers = [];
    this.workers = [];
  }
}
