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
    timeoutMs = 8000
  ): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const collected: string[] = [];
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error('Stockfish response timeout'));
      }, timeoutMs);

      const onLine = (line: string) => {
        collected.push(line);
        if (predicate(line)) {
          cleanup();
          resolve(collected);
        }
      };

      const cleanup = () => {
        window.clearTimeout(timer);
        this.lineListeners = this.lineListeners.filter((l) => l !== onLine);
      };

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
        const baseUrl = import.meta.env.BASE_URL || './';
        const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
        const workerUrl = new URL(
          `${normalizedBase}stockfish/stockfish-19-lite-single.js`,
          document.baseURI
        ).href;
        const worker = new Worker(workerUrl);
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
            scoreCp = rawMate > 0 ? 10000 - Math.abs(rawMate) * 10 : -10000 + Math.abs(rawMate) * 10;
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
    depth = 11,
    multiPv = 2,
    signal?: AbortSignal
  ): Promise<PositionEval> {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const buildFallback = (): PositionEval => {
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
    };

    const status = await this.init();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (status !== 'ready' || !this.worker) {
      return buildFallback();
    }

    return this.enqueue(async () => {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (!this.worker) return buildFallback();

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

      const isWhite = chess.turn() === 'w';
      const sign = isWhite ? 1 : -1;

      this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
      const waitPromise = this.waitForLine(
        (l) => l.startsWith('bestmove '),
        15000
      );
      this.worker.postMessage(`position fen ${chess.fen()}`);
      this.worker.postMessage(`go depth ${depth}`);
      const lines = await waitPromise;
      this.worker.postMessage('setoption name MultiPV value 1');

      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const latestByPv = new Map<
        number,
        { evalCpWhite: number; mateWhite: number | null; pvUci: string[] }
      >();

      for (const line of lines) {
        if (!line.startsWith('info ') || !line.includes(' score ')) continue;
        const pvIdxMatch = /\bmultipv (\d+)/.exec(line);
        const pvIdx = pvIdxMatch ? Number(pvIdxMatch[1]) : 1;
        const cpMatch = /\bscore cp (-?\d+)/.exec(line);
        const mateMatch = /\bscore mate (-?\d+)/.exec(line);
        const pvMatch = /\bpv (.+)$/.exec(line);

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
        }
        const pvUci = pvMatch ? pvMatch[1].trim().split(/\s+/) : [];
        if (pvUci.length === 0) continue;

        latestByPv.set(pvIdx, { evalCpWhite, mateWhite, pvUci });
      }

      const pv1 = latestByPv.get(1);
      if (!pv1) return buildFallback();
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
      return buildFallback();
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
