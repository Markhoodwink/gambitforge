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

export function cpToWinPercent(
  cpWhite: number,
  mateWhite: number | null = null
): number {
  if (mateWhite !== null && mateWhite !== undefined && mateWhite !== 0) {
    return mateWhite > 0 ? 100 : 0;
  }
  const clamped = Math.max(-1000, Math.min(1000, cpWhite));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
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
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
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

  const node = getNodeById(normalizeFen(fenBefore));
  const isRegistryBook =
    Boolean(node?.expectedMove && node.expectedMove.uci === playedUci) ||
    Boolean(
      node?.opponentReplies?.some((r) => r.uci === playedUci)
    );

  if (isRegistryBook || (ply <= 6 && winDrop <= 2.2)) {
    return {
      classification: 'book',
      winPctBefore,
      winPctAfter,
      winDrop,
    };
  }

  const sign = side === 'w' ? 1 : -1;
  const evalBeforeMoverCp = evalBefore.evalCpWhite * sign;
  const evalAfterMoverCp = evalAfter.evalCpWhite * sign;
  const mateBeforeMover =
    evalBefore.mateWhite !== null ? evalBefore.mateWhite * sign : null;
  const mateAfterMover =
    evalAfter.mateWhite !== null ? evalAfter.mateWhite * sign : null;

  // Allowing forced mate
  if (mateAfterMover !== null && mateAfterMover < 0) {
    return {
      classification: 'blunder',
      winPctBefore,
      winPctAfter,
      winDrop,
    };
  }

  // Missing a forced mate
  if (
    mateBeforeMover !== null &&
    mateBeforeMover > 0 &&
    (mateAfterMover === null || mateAfterMover <= 0)
  ) {
    return {
      classification: winPctAfter >= 60 ? 'miss' : 'blunder',
      winPctBefore,
      winPctAfter,
      winDrop,
    };
  }

  const isTopMove =
    playedUci === evalBefore.bestMoveUci || winDrop <= 0.8;

  const chessBefore = safeCreateChess(fenBefore);
  const legalMovesCount = chessBefore.moves().length;
  const cpLoss = Math.max(0, evalBeforeMoverCp - evalAfterMoverCp);

  const secondBestWin =
    evalBefore.secondBestCpWhite !== undefined
      ? moverWinPercent(
          evalBefore.secondBestCpWhite,
          evalBefore.secondBestMateWhite ?? null,
          side
        )
      : undefined;
  const secondBestWinDrop =
    secondBestWin !== undefined ? winPctBefore - secondBestWin : undefined;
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

  const brilliantMoveQuality =
    winDrop <= 2.5 || cpLoss <= 30 || playedUci === evalBefore.bestMoveUci;
  const brilliantNotAlreadyWon =
    (mateAfterMover !== null && mateAfterMover > 0) ||
    (winPctBefore < 88 && evalBeforeMoverCp < 550);
  const brilliantAfterOk =
    evalAfterMoverCp >= -75 ||
    winPctAfter >= 42 ||
    (mateAfterMover !== null && mateAfterMover > 0);
  const case2GapOk =
    !sacrifice.isCase2 ||
    (secondBestWinDrop !== undefined && secondBestWinDrop >= 6) ||
    (secondBestCpGap !== undefined && secondBestCpGap >= 70) ||
    (secondBestWinDrop === undefined && winDrop <= 1.0);

  if (
    sacrifice.isSacrifice &&
    brilliantMoveQuality &&
    brilliantNotAlreadyWon &&
    brilliantAfterOk &&
    case2GapOk
  ) {
    return {
      classification: 'brilliant',
      winPctBefore,
      winPctAfter,
      winDrop,
      sacrificeInfo: sacrifice,
    };
  }

  // Great: non-forced best/near-best move with significant gap to 2nd-best move
  if (
    legalMovesCount >= 2 &&
    winDrop <= 1.5 &&
    evalBefore.secondBestCpWhite !== undefined &&
    secondBestWinDrop !== undefined &&
    secondBestCpGap !== undefined
  ) {
    const secondMoverCp = evalBefore.secondBestCpWhite * sign;
    const isClearGreat =
      secondBestWinDrop >= 12 ||
      (evalBeforeMoverCp >= 70 && secondMoverCp <= 20 && secondBestCpGap >= 90) ||
      (evalBeforeMoverCp >= -20 && secondMoverCp <= -150);
    if (isClearGreat) {
      return {
        classification: 'great',
        winPctBefore,
        winPctAfter,
        winDrop,
      };
    }
  }

  if (isTopMove) {
    return {
      classification: 'best',
      winPctBefore,
      winPctAfter,
      winDrop,
    };
  }

  // Miss: opponent just blundered/mistook giving >=68% winning chance, and mover failed to capitalize
  if (
    prevOpponentWinDrop >= 14 &&
    winPctBefore >= 68 &&
    winDrop >= 14 &&
    evalAfterMoverCp >= -150
  ) {
    return {
      classification: 'miss',
      winPctBefore,
      winPctAfter,
      winDrop,
    };
  }

  if (winDrop <= 3) {
    return { classification: 'excellent', winPctBefore, winPctAfter, winDrop };
  }
  if (winDrop <= 7) {
    return { classification: 'good', winPctBefore, winPctAfter, winDrop };
  }
  if (winDrop <= 13) {
    return { classification: 'inaccuracy', winPctBefore, winPctAfter, winDrop };
  }
  if (winDrop <= 22) {
    return { classification: 'mistake', winPctBefore, winPctAfter, winDrop };
  }
  return { classification: 'blunder', winPctBefore, winPctAfter, winDrop };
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

function estimateSideElo(
  accuracy: number,
  ownHeaderElo?: number,
  oppHeaderElo?: number
): number {
  const baseFromAcc = 650 + Math.pow(Math.max(0, Math.min(100, accuracy)) / 100, 1.45) * 1950;
  const contextElo = ownHeaderElo ?? oppHeaderElo;
  const blended = contextElo
    ? baseFromAcc * 0.65 + contextElo * 0.35
    : baseFromAcc;
  return Math.max(800, Math.min(2700, Math.round(blended / 10) * 10));
}

function computePhaseVerdict(acc: number | null): string {
  if (acc === null) return '—';
  if (acc >= 90) return 'Отлично';
  if (acc >= 78) return 'Уверенно';
  if (acc >= 62) return 'Есть ошибки';
  return 'Провал';
}

function computeAggregateAccuracy(moves: ReviewedMove[]): number {
  if (moves.length === 0) return 100;
  let weightedSum = 0;
  let totalWeight = 0;

  for (const m of moves) {
    // Weight non-trivial positions higher so obvious book/forced moves don't inflate accuracy
    const isTrivialBook = m.classification === 'book';
    const volatility =
      m.winPctBefore >= 95 || m.winPctBefore <= 5 ? 0.55 : 1.15;
    const w = isTrivialBook ? 0.6 : volatility;
    weightedSum += m.accuracy * w;
    totalWeight += w;
  }

  return Math.round((weightedSum / Math.max(0.01, totalWeight)) * 10) / 10;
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

    const { classification, winPctBefore, winPctAfter, winDrop, sacrificeInfo } =
      classifyMove({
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

    const accuracy =
      classification === 'book'
        ? 100
        : Math.round(computeMoveAccuracy(winPctBefore, winPctAfter) * 10) / 10;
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
      estimatedElo: estimateSideElo(
        whiteAcc,
        game.headers.whiteElo,
        game.headers.blackElo
      ),
      counts: whiteCounts,
    },
    black: {
      accuracy: blackAcc,
      acpl: computeAcpl(blackMoves),
      estimatedElo: estimateSideElo(
        blackAcc,
        game.headers.blackElo,
        game.headers.whiteElo
      ),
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
