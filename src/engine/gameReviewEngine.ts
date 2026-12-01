import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { getNodeById } from '../data/openingsRegistry';
import { DEFAULT_START_FEN, safeCreateChess } from './chessUtils';
import { normalizeFen, toUci } from './openingGraph';
import { detectGenuineSacrifice, type GenuineSacrificeResult } from './see';
import { analyzeTacticalMove } from './tacticalExplainer';

export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface ParsedPgnHeaders {
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: string;
  event?: string;
  opening?: string;
}

export interface ParsedPgnFrame {
  ply: number;
  moveNumber: number;
  side: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
}

export interface ParsedPgnGame {
  headers: ParsedPgnHeaders;
  frames: ParsedPgnFrame[];
  startFen: string;
}

export interface EngineLine {
  pvIndex: number;
  evalCpWhite: number;
  mateWhite: number | null;
  pvUci: string[];
  firstMoveUci: string;
}

export interface PositionEval {
  bestMoveUci: string;
  /** Centipawn score from White's perspective */
  evalCpWhite: number;
  /** Mate in N moves from White's perspective (positive = White mates) */
  mateWhite: number | null;
  pvUci: string[];
  secondBestCpWhite?: number;
  secondBestMateWhite?: number | null;
  lines?: EngineLine[];
}

export interface ReviewedMove extends ParsedPgnFrame {
  classification: MoveClassification;
  accuracy: number;
  winPctBefore: number;
  winPctAfter: number;
  winDrop: number;
  evalBeforeWhiteCp: number;
  evalAfterWhiteCp: number;
  mateBeforeWhite: number | null;
  mateAfterWhite: number | null;
  bestMoveUci: string;
  bestMoveSan: string;
  pvSan: string[];
  refutationPvSan?: string[];
  phase: GamePhase;
  coachHeadline?: string;
  coachComment: string;
  pvDisplay?: string;
}

export interface SideSummary {
  accuracy: number;
  acpl: number;
  estimatedElo: number;
  counts: Record<MoveClassification, number>;
}

export interface PhaseSummary {
  phase: GamePhase;
  label: string;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  whiteVerdict: string;
  blackVerdict: string;
}

export interface GameReviewReport {
  game: ParsedPgnGame;
  moves: ReviewedMove[];
  white: SideSummary;
  black: SideSummary;
  phases: PhaseSummary[];
  keyMomentPlies: number[];
  depth: number;
}

const PIECE_VALUES_CP: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

export const CLASSIFICATION_META: Record<
  MoveClassification,
  {
    label: string;
    shortBadge: string;
    colorVar: string;
    bgVar: string;
    borderVar: string;
  }
> = {
  book: {
    label: 'Книжный',
    shortBadge: '📖',
    colorVar: 'var(--text-secondary)',
    bgVar: 'var(--bg-surface-2)',
    borderVar: 'var(--border-strong)',
  },
  brilliant: {
    label: 'Блестящий',
    shortBadge: '!!',
    colorVar: '#06b6d4',
    bgVar: 'rgba(6, 182, 212, 0.16)',
    borderVar: 'rgba(6, 182, 212, 0.45)',
  },
  great: {
    label: 'Отличный',
    shortBadge: '!',
    colorVar: 'var(--info)',
    bgVar: 'var(--info-soft)',
    borderVar: 'var(--info-border)',
  },
  best: {
    label: 'Лучший',
    shortBadge: '★',
    colorVar: 'var(--success)',
    bgVar: 'var(--success-soft)',
    borderVar: 'var(--success-border)',
  },
  excellent: {
    label: 'Очень хорошо',
    shortBadge: '✓',
    colorVar: 'var(--success)',
    bgVar: 'var(--success-soft)',
    borderVar: 'var(--success-border)',
  },
  good: {
    label: 'Хороший',
    shortBadge: '•',
    colorVar: 'var(--text-secondary)',
    bgVar: 'var(--bg-surface-2)',
    borderVar: 'var(--border-subtle)',
  },
  inaccuracy: {
    label: 'Неточность',
    shortBadge: '?!',
    colorVar: 'var(--warning)',
    bgVar: 'var(--warning-soft)',
    borderVar: 'var(--warning-border)',
  },
  mistake: {
    label: 'Ошибка',
    shortBadge: '?',
    colorVar: '#ea580c',
    bgVar: 'rgba(234, 88, 12, 0.16)',
    borderVar: 'rgba(234, 88, 12, 0.42)',
  },
  miss: {
    label: 'Упущенный шанс',
    shortBadge: '✕',
    colorVar: '#f59e0b',
    bgVar: 'rgba(245, 158, 11, 0.16)',
    borderVar: 'rgba(245, 158, 11, 0.42)',
  },
  blunder: {
    label: 'Зевок',
    shortBadge: '??',
    colorVar: 'var(--danger)',
    bgVar: 'var(--danger-soft)',
    borderVar: 'var(--danger-border)',
  },
};

export function createEmptyClassificationCounts(): Record<
  MoveClassification,
  number
> {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export function cpToExpectedPoints(
  cpWhite: number,
  mateWhite: number | null = null
): number {
  if (mateWhite !== null && mateWhite !== undefined && mateWhite !== 0) {
    return mateWhite > 0 ? 1 : 0;
  }
  const clamped = Math.max(-1200, Math.min(1200, cpWhite));
  return 1 / (1 + Math.exp(-0.004 * clamped));
}

export function cpToWinPercent(
  cpWhite: number,
  mateWhite: number | null = null
): number {
  return cpToExpectedPoints(cpWhite, mateWhite) * 100;
}

export function moverWinPercent(
  cpWhite: number,
  mateWhite: number | null,
  side: 'w' | 'b'
): number {
  const whitePct = cpToWinPercent(cpWhite, mateWhite);
  return side === 'w' ? whitePct : 100 - whitePct;
}

export function computeMoveAccuracy(
  winPctBefore: number,
  winPctAfter: number
): number {
  const drop = Math.max(0, winPctBefore - winPctAfter);
  const raw = 100 * Math.exp(-0.052 * drop);
  return Math.max(0, Math.min(100, raw));
}

export function formatEvalLabel(
  cpWhite: number,
  mateWhite: number | null = null
): string {
  if (mateWhite !== null && mateWhite !== undefined && mateWhite !== 0) {
    return mateWhite > 0 ? `M${Math.abs(mateWhite)}` : `-M${Math.abs(mateWhite)}`;
  }
  const pawns = cpWhite / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

export function uciToSanSafe(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return uci;
  const chess = safeCreateChess(fen);
  try {
    const m = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return m ? m.san : uci;
  } catch {
    return uci;
  }
}

export function pvUciToSan(fen: string, pvUci: string[], maxMoves = 5): string[] {
  const chess = safeCreateChess(fen);
  const out: string[] = [];
  for (const uci of pvUci.slice(0, maxMoves)) {
    if (!uci || uci.length < 4) break;
    try {
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!m) break;
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

function getNonPawnMaterialCp(fen: string, side?: 'w' | 'b'): number {
  const chess = safeCreateChess(fen);
  const board = chess.board();
  let sum = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const sq = board[r][c];
      if (!sq || sq.type === 'p' || sq.type === 'k') continue;
      if (side && sq.color !== side) continue;
      sum += PIECE_VALUES_CP[sq.type] ?? 0;
    }
  }
  return sum;
}

function getTotalMaterialCp(fen: string, side: 'w' | 'b'): number {
  const chess = safeCreateChess(fen);
  const board = chess.board();
  let sum = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const sq = board[r][c];
      if (!sq || sq.color !== side) continue;
      sum += PIECE_VALUES_CP[sq.type] ?? 0;
    }
  }
  return sum;
}

export function detectGamePhase(ply: number, fen: string): GamePhase {
  if (ply <= 14) return 'opening';
  const totalNonPawn = getNonPawnMaterialCp(fen);
  if (totalNonPawn <= 2600) return 'endgame';
  return 'middlegame';
}

function resolveMoveMeta(
  fenBefore: string,
  playedUci: string,
  toSquare: string
): {
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
} | null {
  const chess = safeCreateChess(fenBefore);
  if (playedUci.length >= 4) {
    try {
      const m = chess.move({
        from: playedUci.slice(0, 2),
        to: playedUci.slice(2, 4),
        promotion: playedUci.length > 4 ? playedUci[4] : undefined,
      });
      if (m) {
        return {
          from: m.from,
          to: m.to,
          piece: m.piece,
          captured: m.captured,
        };
      }
    } catch {
      // fall through
    }
  }
  const destPiece = chess.get(toSquare as Square);
  if (destPiece) {
    return {
      from: (playedUci.slice(0, 2) || toSquare) as Square,
      to: toSquare as Square,
      piece: destPiece.type,
    };
  }
  return null;
}

export function classifyMove(params: {
  ply: number;
  side: 'w' | 'b';
  fenBefore: string;
  fenAfter: string;
  playedUci: string;
  toSquare: string;
  evalBefore: PositionEval;
  evalAfter: PositionEval;
  prevOpponentWinDrop?: number;
}): {
  classification: MoveClassification;
  winPctBefore: number;
  winPctAfter: number;
  winDrop: number;
  effectiveWinDrop: number;
  sacrificeInfo?: GenuineSacrificeResult | null;
} {
  const {
    ply,
    side,
    fenBefore,
    fenAfter,
    playedUci,
    toSquare,
    evalBefore,
    evalAfter,
    prevOpponentWinDrop = 0,
  } = params;

  const winPctBefore = moverWinPercent(
    evalBefore.evalCpWhite,
    evalBefore.mateWhite,
    side
  );
  const winPctAfter = moverWinPercent(
    evalAfter.evalCpWhite,
    evalAfter.mateWhite,
    side
  );
  const winDrop = Math.max(0, winPctBefore - winPctAfter);
  const epBefore = winPctBefore / 100;
  const epAfter = winPctAfter / 100;
  const epDrop = winDrop / 100;

  const node = getNodeById(normalizeFen(fenBefore));
  const isRegistryBook =
    Boolean(node?.expectedMove && node.expectedMove.uci === playedUci) ||
    Boolean(
      node?.opponentReplies?.some((r) => r.uci === playedUci)
    );

  if (isRegistryBook || (ply <= 6 && epDrop <= 0.022)) {
    return {
      classification: 'book',
      winPctBefore,
      winPctAfter,
      winDrop,
      effectiveWinDrop: winDrop,
    };
  }

  const sign = side === 'w' ? 1 : -1;
  const evalBeforeMoverCp = evalBefore.evalCpWhite * sign;
  const evalAfterMoverCp = evalAfter.evalCpWhite * sign;
  const mateBeforeMover =
    evalBefore.mateWhite !== null ? evalBefore.mateWhite * sign : null;
  const mateAfterMover =
    evalAfter.mateWhite !== null ? evalAfter.mateWhite * sign : null;
  const cpLoss = Math.max(0, evalBeforeMoverCp - evalAfterMoverCp);

  // Catch severe centipawn blunders when already behind (e.g. hanging a piece at -3.0 -> -6.0)
  const severeBehindFloor =
    cpLoss >= 250 && Math.abs(evalBeforeMoverCp) <= 450
      ? 0.15 + Math.min(0.1, (cpLoss - 250) / 1500)
      : 0;
  const effectiveEpDrop = Math.max(epDrop, severeBehindFloor);
  const effectiveWinDrop = effectiveEpDrop * 100;

  // Allowing forced mate when safe / not already getting mated
  if (
    mateAfterMover !== null &&
    mateAfterMover < 0 &&
    (mateBeforeMover === null || mateBeforeMover >= 0)
  ) {
    return {
      classification: 'blunder',
      winPctBefore,
      winPctAfter,
      winDrop,
      effectiveWinDrop: Math.max(effectiveWinDrop, 25),
    };
  }

  // Missing a forced mate
  if (
    mateBeforeMover !== null &&
    mateBeforeMover > 0 &&
    (mateAfterMover === null || mateAfterMover <= 0)
  ) {
    return {
      classification: epAfter >= 0.6 ? 'miss' : 'blunder',
      winPctBefore,
      winPctAfter,
      winDrop,
      effectiveWinDrop,
    };
  }

  const isTopMove =
    playedUci === evalBefore.bestMoveUci || epDrop <= 0.005;

  const chessBefore = safeCreateChess(fenBefore);
  const legalMovesCount = chessBefore.moves().length;

  const secondBestWin =
    evalBefore.secondBestCpWhite !== undefined
      ? moverWinPercent(
          evalBefore.secondBestCpWhite,
          evalBefore.secondBestMateWhite ?? null,
          side
        )
      : undefined;
  const secondBestEpDrop =
    secondBestWin !== undefined ? (winPctBefore - secondBestWin) / 100 : undefined;
  const secondBestCpGap =
    evalBefore.secondBestCpWhite !== undefined
      ? evalBeforeMoverCp - evalBefore.secondBestCpWhite * sign
      : undefined;

  // Brilliant: genuine non-pawn sacrifice checked by real SEE
  const moveMeta = resolveMoveMeta(fenBefore, playedUci, toSquare);
  const sacrifice =
    legalMovesCount >= 2 && moveMeta
      ? detectGenuineSacrifice(fenBefore, fenAfter, moveMeta)
      : { isSacrifice: false, netLossCp: 0 };

  const forcesMateFromNonMate =
    (mateBeforeMover === null || mateBeforeMover <= 0) &&
    mateAfterMover !== null &&
    mateAfterMover > 0;
  const secondBestEvalMoverCp =
    evalBefore.secondBestCpWhite !== undefined
      ? evalBefore.secondBestCpWhite * sign
      : undefined;
  const secondBestMateMover =
    evalBefore.secondBestMateWhite !== undefined &&
    evalBefore.secondBestMateWhite !== null
      ? evalBefore.secondBestMateWhite * sign
      : null;
  const forcesMateOverSecondBest =
    mateAfterMover !== null &&
    mateAfterMover > 0 &&
    (secondBestMateMover === null || secondBestMateMover <= 0);

  const brilliantMoveQuality =
    epDrop <= 0.02 || playedUci === evalBefore.bestMoveUci || cpLoss <= 30;
  const brilliantAfterOk =
    evalAfterMoverCp >= -75 ||
    (mateAfterMover !== null && mateAfterMover > 0);

  let brilliantEligibilityOk = false;
  if (sacrifice.isSacrifice && !sacrifice.isCase2) {
    if (secondBestEvalMoverCp !== undefined) {
      const notAlreadyTriviallyWon =
        forcesMateOverSecondBest ||
        secondBestEvalMoverCp < 600 ||
        (secondBestWin !== undefined && secondBestWin < 95.5);
      const impactfulWhenAhead =
        secondBestEvalMoverCp < 200 ||
        evalAfterMoverCp - secondBestEvalMoverCp >= 120 ||
        (secondBestWin !== undefined && winPctAfter - secondBestWin >= 3) ||
        forcesMateOverSecondBest;
      brilliantEligibilityOk = notAlreadyTriviallyWon && impactfulWhenAhead;
    } else {
      brilliantEligibilityOk =
        forcesMateFromNonMate || evalBeforeMoverCp < 950;
    }
  } else if (sacrifice.isSacrifice && sacrifice.isCase2) {
    const notAlreadyWonCase2 =
      forcesMateOverSecondBest ||
      (secondBestEvalMoverCp !== undefined
        ? secondBestEvalMoverCp < 500
        : evalBeforeMoverCp < 500);
    const case2GapOk =
      (secondBestEpDrop !== undefined && secondBestEpDrop >= 0.08) ||
      (secondBestCpGap !== undefined && secondBestCpGap >= 120) ||
      (secondBestEvalMoverCp !== undefined &&
        evalAfterMoverCp - secondBestEvalMoverCp >= 120) ||
      (secondBestEpDrop === undefined && epDrop <= 0.01);
    brilliantEligibilityOk = notAlreadyWonCase2 && case2GapOk;
  }

  if (
    sacrifice.isSacrifice &&
    brilliantMoveQuality &&
    brilliantAfterOk &&
    brilliantEligibilityOk
  ) {
    return {
      classification: 'brilliant',
      winPctBefore,
      winPctAfter,
      winDrop,
      effectiveWinDrop,
      sacrificeInfo: sacrifice,
    };
  }

  // Great: non-forced best/near-best move with significant gap to 2nd-best move
  if (
    legalMovesCount >= 2 &&
    epDrop <= 0.015 &&
    evalBefore.secondBestCpWhite !== undefined &&
    secondBestEpDrop !== undefined &&
    secondBestCpGap !== undefined
  ) {
    const secondMoverCp = evalBefore.secondBestCpWhite * sign;
    const isClearGreat =
      secondBestEpDrop >= 0.12 ||
      (evalBeforeMoverCp >= 70 && secondMoverCp <= 20 && secondBestCpGap >= 90) ||
      (evalBeforeMoverCp >= -20 && secondMoverCp <= -150);
    if (isClearGreat) {
      return {
        classification: 'great',
        winPctBefore,
        winPctAfter,
        winDrop,
        effectiveWinDrop,
      };
    }
  }

  if (isTopMove) {
    return {
      classification: 'best',
      winPctBefore,
      winPctAfter,
      winDrop,
      effectiveWinDrop,
    };
  }

  // Miss: opponent just made mistake/blunder giving >=65% winning chance, and mover failed to capitalize
  if (
    prevOpponentWinDrop >= 10 &&
    (epBefore >= 0.65 || (mateBeforeMover !== null && mateBeforeMover > 0)) &&
    effectiveEpDrop >= 0.12 &&
    evalAfterMoverCp >= -150
  ) {
    return {
      classification: 'miss',
      winPctBefore,
      winPctAfter,
      winDrop,
      effectiveWinDrop,
    };
  }

  if (effectiveEpDrop <= 0.02) {
    return { classification: 'excellent', winPctBefore, winPctAfter, winDrop, effectiveWinDrop };
  }
  if (effectiveEpDrop <= 0.05) {
    return { classification: 'good', winPctBefore, winPctAfter, winDrop, effectiveWinDrop };
  }
  if (effectiveEpDrop <= 0.1) {
    return { classification: 'inaccuracy', winPctBefore, winPctAfter, winDrop, effectiveWinDrop };
  }
  if (effectiveEpDrop <= 0.2) {
    return { classification: 'mistake', winPctBefore, winPctAfter, winDrop, effectiveWinDrop };
  }
  return { classification: 'blunder', winPctBefore, winPctAfter, winDrop, effectiveWinDrop };
}

export function generateCoachComment(params: {
  moveNumber: number;
  side: 'w' | 'b';
  san: string;
  classification: MoveClassification;
  bestMoveSan: string;
  evalBeforeWhiteCp: number;
  evalAfterWhiteCp: number;
  mateBeforeWhite: number | null;
  mateAfterWhite: number | null;
  pvSan: string[];
  fenBefore: string;
  fenAfter: string;
}): string {
  const {
    moveNumber,
    side,
    san,
    classification,
    bestMoveSan,
    evalBeforeWhiteCp,
    evalAfterWhiteCp,
    mateBeforeWhite,
    mateAfterWhite,
    pvSan,
    fenBefore,
    fenAfter,
  } = params;

  const prefix = side === 'w' ? `${moveNumber}.` : `${moveNumber}...`;
  const sign = side === 'w' ? 1 : -1;
  const evalBeforeStr = formatEvalLabel(evalBeforeWhiteCp, mateBeforeWhite);
  const evalAfterStr = formatEvalLabel(evalAfterWhiteCp, mateAfterWhite);
  const mateAfterMover = mateAfterWhite !== null ? mateAfterWhite * sign : null;
  const mateBeforeMover = mateBeforeWhite !== null ? mateBeforeWhite * sign : null;

  if (classification === 'book') {
    return `Книжный ход по теории (${prefix} ${san}). Позиция остаётся в рамках классического дебютного рисунка.`;
  }
  if (classification === 'brilliant') {
    const cont = pvSan.length > 0 ? ` Главная идея: ${pvSan.slice(0, 3).join(' ')}.` : '';
    return `Блестящая жертва ${prefix} ${san}! Вы отдаёте материал ради решающей инициативы и сохраняете оценку ${evalAfterStr}.${cont}`;
  }
  if (classification === 'great') {
    return `Отличный единственный ход ${prefix} ${san}! Другие продолжения заметно хуже, а здесь вы удерживаете ${evalAfterStr}.`;
  }
  if (classification === 'best') {
    return `Сильнейший ход движка ${prefix} ${san} (оценка ${evalAfterStr}).`;
  }
  if (classification === 'excellent') {
    return `Очень точный ход ${prefix} ${san} (оценка ${evalAfterStr}). Почти не уступает первой линии ${bestMoveSan}.`;
  }
  if (classification === 'good') {
    return `Надёжный игровой ход ${prefix} ${san} (${evalAfterStr}). Альтернатива движка — ${bestMoveSan}.`;
  }

  if (mateAfterMover !== null && mateAfterMover < 0) {
    const pvHint = pvSan.length > 0 ? ` после ${pvSan.slice(0, 3).join(' ')}` : '';
    return `Ход ${prefix} ${san} допускает форсированный мат в ${Math.abs(mateAfterMover)} ход(а)${pvHint}. Сильнее было ${prefix} ${bestMoveSan}.`;
  }

  if (mateBeforeMover !== null && mateBeforeMover > 0 && (mateAfterMover === null || mateAfterMover <= 0)) {
    return `Упущен форсированный мат в ${mateBeforeMover} ход(а) через ${prefix} ${bestMoveSan}! После ${san} оценка изменилась на ${evalAfterStr}.`;
  }

  const opp: 'w' | 'b' = side === 'w' ? 'b' : 'w';
  const matBefore = getTotalMaterialCp(fenBefore, side) - getTotalMaterialCp(fenBefore, opp);
  const matAfter = getTotalMaterialCp(fenAfter, side) - getTotalMaterialCp(fenAfter, opp);
  const matHint =
    matAfter - matBefore <= -100
      ? ' Возникает материальный урон.'
      : '';

  if (classification === 'miss') {
    return `Упущенный шанс: соперник ошибся, но ${prefix} ${san} не использует перевес (оценка ${evalAfterStr} вместо ${evalBeforeStr}). Сильнее было ${prefix} ${bestMoveSan}.`;
  }
  if (classification === 'inaccuracy') {
    return `Неточность ${prefix} ${san}: оценка изменилась с ${evalBeforeStr} до ${evalAfterStr}.${matHint} Точнее было ${prefix} ${bestMoveSan}.`;
  }
  if (classification === 'mistake') {
    return `Ошибка ${prefix} ${san} — перевес ускользает (${evalAfterStr} вместо ${evalBeforeStr}).${matHint} Сильнее было ${prefix} ${bestMoveSan}.`;
  }
  return `Грубый зевок ${prefix} ${san}! Оценка резко ухудшилась с ${evalBeforeStr} до ${evalAfterStr}.${matHint} Необходимо было играть ${prefix} ${bestMoveSan}.`;
}

export function extractLichessGameId(raw: string): string | null {
  const trimmed = raw.trim();
  const match = /(?:https?:\/\/)?(?:www\.)?lichess\.org\/([a-zA-Z0-9]{8,12})(?:[/?#\s]|$)/.exec(
    trimmed
  );
  return match ? match[1] : null;
}

function stripPgnAnnotations(raw: string): string {
  return raw
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\r/g, '\n');
}

export function parseReviewPgn(rawInput: string): ParsedPgnGame | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const headers: ParsedPgnHeaders = {
    white: 'Белые',
    black: 'Чёрные',
    result: '*',
  };

  const headerRegex = /^\s*\[([A-Za-z0-9_]+)\s+"([^"]*)"\]\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(trimmed)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2].trim();
    if (key === 'white' && val) headers.white = val;
    else if (key === 'black' && val) headers.black = val;
    else if (key === 'whiteelo' && /^\d+$/.test(val)) headers.whiteElo = Number(val);
    else if (key === 'blackelo' && /^\d+$/.test(val)) headers.blackElo = Number(val);
    else if (key === 'result' && val) headers.result = val;
    else if (key === 'event' && val) headers.event = val;
    else if (key === 'opening' && val) headers.opening = val;
  }

  const bodyOnly = stripPgnAnnotations(
    trimmed.replace(/^\s*\[[^\]]+\]\s*$/gm, ' ')
  );

  // Try chess.js loadPgn first, then fallback to token-by-token parsing
  const chess = new Chess();
  let historyMoves: Move[] = [];
  let loaded = false;
  try {
    chess.loadPgn(trimmed, { strict: false });
    historyMoves = chess.history({ verbose: true });
    if (historyMoves.length > 0) loaded = true;
  } catch {
    loaded = false;
  }

  if (!loaded) {
    const tokens = bodyOnly
      .replace(/\d+\.(\.\.)?/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(
        (t) =>
          t.length > 0 &&
          t !== '1-0' &&
          t !== '0-1' &&
          t !== '1/2-1/2' &&
          t !== '*'
      );
    const replay = new Chess();
    for (const tok of tokens) {
      try {
        const res = replay.move(tok);
        if (!res) break;
      } catch {
        break;
      }
    }
    historyMoves = replay.history({ verbose: true });
  }

  if (historyMoves.length === 0) return null;

  const walker = new Chess();
  const startFen = walker.fen();
  const frames: ParsedPgnFrame[] = [];

  for (let i = 0; i < historyMoves.length; i += 1) {
    const m = historyMoves[i];
    const fenBefore = walker.fen();
    const moveNumber = walker.moveNumber();
    const side = walker.turn();
    const res = walker.move(m.san);
    if (!res) break;
    frames.push({
      ply: i + 1,
      moveNumber,
      side,
      san: res.san,
      uci: toUci(res),
      from: res.from,
      to: res.to,
      fenBefore,
      fenAfter: walker.fen(),
    });
  }

  if (frames.length === 0) return null;
  return { headers, frames, startFen };
}

const UNANCHORED_ELO_CURVE: ReadonlyArray<readonly [number, number]> = [
  [35, 300],
  [55, 650],
  [70, 1150],
  [82, 1600],
  [90, 2000],
  [96, 2400],
  [100, 2750],
];

const EXPECTED_ACC_BY_ELO: ReadonlyArray<readonly [number, number]> = [
  [300, 52],
  [700, 60.5],
  [1200, 72],
  [1600, 80],
  [2000, 86],
  [2500, 92.5],
  [2800, 96],
];

function interpolateCurve(
  x: number,
  points: ReadonlyArray<readonly [number, number]>
): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (x <= x1) {
      const t = (x - x0) / Math.max(1e-6, x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return points[points.length - 1][1];
}

/**
 * Estimates Chess.com-style performance Elo for a game side.
 * Anchors to PGN player/opponent ratings when available, otherwise uses an unanchored accuracy curve.
 */
export function estimateGameRating(
  accuracy: number,
  options?: { playerElo?: number; opponentElo?: number }
): number {
  const clampedAcc = Math.max(0, Math.min(100, accuracy));
  const ratings = [options?.playerElo, options?.opponentElo].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  );

  if (ratings.length === 0) {
    const unanchored = interpolateCurve(clampedAcc, UNANCHORED_ELO_CURVE);
    return Math.max(200, Math.min(2850, Math.round(unanchored / 10) * 10));
  }

  const rawAvg = ratings.reduce((sum, r) => sum + r, 0) / ratings.length;
  const avgElo = Math.max(300, Math.min(2800, rawAvg));
  const expectedAcc = interpolateCurve(avgElo, EXPECTED_ACC_BY_ELO);
  const rawElo = avgElo + (clampedAcc - expectedAcc) * 22;
  const minElo = Math.max(100, avgElo - 500);
  const maxElo = Math.min(2900, avgElo + 700);
  const bounded = Math.max(minElo, Math.min(maxElo, rawElo));
  return Math.round(bounded / 10) * 10;
}

function computePhaseVerdict(acc: number | null): string {
  if (acc === null) return '—';
  if (acc >= 90) return 'Отлично';
  if (acc >= 78) return 'Уверенно';
  if (acc >= 62) return 'Есть ошибки';
  return 'Провал';
}

export function computeAggregateAccuracy(moves: ReviewedMove[]): number {
  if (moves.length === 0) return 100;
  const nonBook = moves.filter((m) => m.classification !== 'book');
  if (nonBook.length === 0) return 100;

  let weightedArithSum = 0;
  let weightedHarmSum = 0;
  let totalWeight = 0;

  for (const m of nonBook) {
    const p = Math.max(0.02, Math.min(0.98, m.winPctBefore / 100));
    const volatility = 0.4 + 2.4 * p * (1 - p);
    const safeAcc = Math.max(10, m.accuracy);
    weightedArithSum += m.accuracy * volatility;
    weightedHarmSum += volatility / safeAcc;
    totalWeight += volatility;
  }

  const arithMean = weightedArithSum / Math.max(0.01, totalWeight);
  const harmMean = totalWeight / Math.max(1e-6, weightedHarmSum);
  const blended = 0.3 * arithMean + 0.7 * harmMean;
  return Math.round(Math.max(0, Math.min(100, blended)) * 10) / 10;
}

function computeAcpl(moves: ReviewedMove[]): number {
  if (moves.length === 0) return 0;
  let sumLoss = 0;
  for (const m of moves) {
    const sign = m.side === 'w' ? 1 : -1;
    const beforeMover = Math.max(-1000, Math.min(1000, m.evalBeforeWhiteCp * sign));
    const afterMover = Math.max(-1000, Math.min(1000, m.evalAfterWhiteCp * sign));
    sumLoss += Math.max(0, beforeMover - afterMover);
  }
  return Math.round(sumLoss / moves.length);
}

export function buildGameReviewReport(
  game: ParsedPgnGame,
  evalsByPly: PositionEval[],
  depth: number
): GameReviewReport {
  const reviewedMoves: ReviewedMove[] = [];
  let prevOpponentWinDrop = 0;

  for (let i = 0; i < game.frames.length; i += 1) {
    const frame = game.frames[i];
    const evalBefore = evalsByPly[i] ?? {
      bestMoveUci: frame.uci,
      evalCpWhite: 0,
      mateWhite: null,
      pvUci: [frame.uci],
    };
    const evalAfter = evalsByPly[i + 1] ?? {
      bestMoveUci: '',
      evalCpWhite: evalBefore.evalCpWhite,
      mateWhite: evalBefore.mateWhite,
      pvUci: [],
    };

    const {
      classification,
      winPctBefore,
      winPctAfter,
      winDrop,
      effectiveWinDrop,
      sacrificeInfo,
    } = classifyMove({
      ply: frame.ply,
      side: frame.side,
      fenBefore: frame.fenBefore,
      fenAfter: frame.fenAfter,
      playedUci: frame.uci,
      toSquare: frame.to,
      evalBefore,
      evalAfter,
      prevOpponentWinDrop,
    });

    const sign = frame.side === 'w' ? 1 : -1;
    const mateBeforeMover =
      evalBefore.mateWhite !== null ? evalBefore.mateWhite * sign : null;
    const mateAfterMover =
      evalAfter.mateWhite !== null ? evalAfter.mateWhite * sign : null;

    let rawAccuracy =
      classification === 'book'
        ? 100
        : computeMoveAccuracy(winPctBefore, winPctBefore - effectiveWinDrop);
    if (
      classification === 'blunder' &&
      mateAfterMover !== null &&
      mateAfterMover < 0
    ) {
      rawAccuracy = Math.min(rawAccuracy, 15);
    } else if (
      classification === 'miss' &&
      mateBeforeMover !== null &&
      mateBeforeMover > 0
    ) {
      rawAccuracy = Math.min(rawAccuracy, 30);
    }
    const accuracy = Math.round(rawAccuracy * 10) / 10;
    const bestMoveSan = uciToSanSafe(frame.fenBefore, evalBefore.bestMoveUci);
    const pvSan = pvUciToSan(frame.fenBefore, evalBefore.pvUci, 6);
    const refutationPvSan = pvUciToSan(frame.fenAfter, evalAfter.pvUci, 6);
    const phase = detectGamePhase(frame.ply, frame.fenBefore);
    const tactical = analyzeTacticalMove({
      moveNumber: frame.moveNumber,
      side: frame.side,
      san: frame.san,
      from: frame.from,
      to: frame.to,
      fenBefore: frame.fenBefore,
      fenAfter: frame.fenAfter,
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

    reviewedMoves.push({
      ...frame,
      classification,
      accuracy,
      winPctBefore,
      winPctAfter,
      winDrop,
      evalBeforeWhiteCp: evalBefore.evalCpWhite,
      evalAfterWhiteCp: evalAfter.evalCpWhite,
      mateBeforeWhite: evalBefore.mateWhite,
      mateAfterWhite: evalAfter.mateWhite,
      bestMoveUci: evalBefore.bestMoveUci,
      bestMoveSan,
      pvSan,
      refutationPvSan,
      phase,
      coachHeadline: tactical.headline,
      coachComment: tactical.reason,
      pvDisplay: tactical.pvDisplay,
    });

    prevOpponentWinDrop = winDrop;
  }

  const whiteMoves = reviewedMoves.filter((m) => m.side === 'w');
  const blackMoves = reviewedMoves.filter((m) => m.side === 'b');

  const whiteCounts = createEmptyClassificationCounts();
  for (const m of whiteMoves) whiteCounts[m.classification] += 1;
  const blackCounts = createEmptyClassificationCounts();
  for (const m of blackMoves) blackCounts[m.classification] += 1;

  const whiteAcc = computeAggregateAccuracy(whiteMoves);
  const blackAcc = computeAggregateAccuracy(blackMoves);

  const phasesSpec: Array<{ phase: GamePhase; label: string }> = [
    { phase: 'opening', label: 'Дебют' },
    { phase: 'middlegame', label: 'Миттельшпиль' },
    { phase: 'endgame', label: 'Эндшпиль' },
  ];

  const phases: PhaseSummary[] = phasesSpec.map(({ phase, label }) => {
    const wPhase = whiteMoves.filter((m) => m.phase === phase);
    const bPhase = blackMoves.filter((m) => m.phase === phase);
    const wAcc = wPhase.length > 0 ? computeAggregateAccuracy(wPhase) : null;
    const bAcc = bPhase.length > 0 ? computeAggregateAccuracy(bPhase) : null;
    return {
      phase,
      label,
      whiteAccuracy: wAcc,
      blackAccuracy: bAcc,
      whiteVerdict: computePhaseVerdict(wAcc),
      blackVerdict: computePhaseVerdict(bAcc),
    };
  });

  const keyMomentPlies = reviewedMoves
    .filter((m) =>
      ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(
        m.classification
      )
    )
    .map((m) => m.ply);

  return {
    game: game,
    moves: reviewedMoves,
    white: {
      accuracy: whiteAcc,
      acpl: computeAcpl(whiteMoves),
      estimatedElo: estimateGameRating(whiteAcc, {
        playerElo: game.headers.whiteElo,
        opponentElo: game.headers.blackElo,
      }),
      counts: whiteCounts,
    },
    black: {
      accuracy: blackAcc,
      acpl: computeAcpl(blackMoves),
      estimatedElo: estimateGameRating(blackAcc, {
        playerElo: game.headers.blackElo,
        opponentElo: game.headers.whiteElo,
      }),
      counts: blackCounts,
    },
    phases,
    keyMomentPlies,
    depth,
  };
}

export function buildPgnFromMovesSan(
  movesSan: string[],
  headers?: Partial<ParsedPgnHeaders>
): string {
  const lines: string[] = [];
  if (headers?.white) lines.push(`[White "${headers.white}"]`);
  if (headers?.black) lines.push(`[Black "${headers.black}"]`);
  if (headers?.result) lines.push(`[Result "${headers.result}"]`);
  if (lines.length > 0) lines.push('');

  const moveTokens: string[] = [];
  for (let i = 0; i < movesSan.length; i += 2) {
    const num = Math.floor(i / 2) + 1;
    const w = movesSan[i];
    const b = movesSan[i + 1];
    moveTokens.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
  }
  lines.push(moveTokens.join(' '));
  return lines.join('\n') || DEFAULT_START_FEN;
}
