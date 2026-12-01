import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { safeCreateChess } from './chessUtils';
import { formatEvalLabel, type MoveClassification } from './gameReviewEngine';

export interface TacticalExplanation {
  headline: string;
  reason: string;
  pvDisplay: string;
}

const PIECE_VALUES_CP: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const PIECE_NAME_ACC: Record<PieceSymbol, string> = {
  p: 'пешку',
  n: 'коня',
  b: 'слона',
  r: 'ладью',
  q: 'ферзя',
  k: 'короля',
};

const PIECE_NAME_GEN: Record<PieceSymbol, string> = {
  p: 'пешки',
  n: 'коня',
  b: 'слона',
  r: 'ладьи',
  q: 'ферзя',
  k: 'короля',
};

const FILES = 'abcdefgh';

function squareToCoords(sq: string): [number, number] | null {
  if (sq.length < 2) return null;
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  if (f < 0 || f > 7 || Number.isNaN(r) || r < 0 || r > 7) return null;
  return [f, r];
}

function coordsToSquare(f: number, r: number): Square | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}` as Square;
}

function getBoardMaterialBalanceCp(chess: Chess, side: 'w' | 'b'): number {
  const board = chess.board();
  let sum = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const sq = board[r][c];
      if (!sq) continue;
      const val = PIECE_VALUES_CP[sq.type] ?? 0;
      sum += sq.color === side ? val : -val;
    }
  }
  return sum;
}

function getAttackedSquaresByPiece(
  chess: Chess,
  fromSq: string,
  pieceType: PieceSymbol,
  pieceColor: 'w' | 'b'
): Square[] {
  const coords = squareToCoords(fromSq);
  if (!coords) return [];
  const [f0, r0] = coords;
  const attacked: Square[] = [];

  if (pieceType === 'p') {
    const dir = pieceColor === 'w' ? 1 : -1;
    for (const df of [-1, 1]) {
      const sq = coordsToSquare(f0 + df, r0 + dir);
      if (sq) attacked.push(sq);
    }
    return attacked;
  }

  if (pieceType === 'n') {
    const jumps = [
      [1, 2],
      [2, 1],
      [2, -1],
      [1, -2],
      [-1, -2],
      [-2, -1],
      [-2, 1],
      [-1, 2],
    ];
    for (const [df, dr] of jumps) {
      const sq = coordsToSquare(f0 + df, r0 + dr);
      if (sq) attacked.push(sq);
    }
    return attacked;
  }

  if (pieceType === 'k') {
    for (let df = -1; df <= 1; df += 1) {
      for (let dr = -1; dr <= 1; dr += 1) {
        if (df === 0 && dr === 0) continue;
        const sq = coordsToSquare(f0 + df, r0 + dr);
        if (sq) attacked.push(sq);
      }
    }
    return attacked;
  }

  const dirs: Array<[number, number]> = [];
  if (pieceType === 'b' || pieceType === 'q') {
    dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  }
  if (pieceType === 'r' || pieceType === 'q') {
    dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  }

  for (const [df, dr] of dirs) {
    let f = f0 + df;
    let r = r0 + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const sq = coordsToSquare(f, r);
      if (!sq) break;
      attacked.push(sq);
      if (chess.get(sq)) break;
      f += df;
      r += dr;
    }
  }

  return attacked;
}

export interface ForkInfo {
  attackerType: PieceSymbol;
  targets: Array<{ type: PieceSymbol; square: Square }>;
}

export function detectFork(
  fen: string,
  square: string,
  attackerSide: 'w' | 'b'
): ForkInfo | null {
  const chess = safeCreateChess(fen);
  const attacker = chess.get(square as Square);
  if (!attacker || attacker.color !== attackerSide || attacker.type === 'k') {
    return null;
  }

  const opp: 'w' | 'b' = attackerSide === 'w' ? 'b' : 'w';
  const attackerVal = PIECE_VALUES_CP[attacker.type];
  const attackedSquares = getAttackedSquaresByPiece(
    chess,
    square,
    attacker.type,
    attackerSide
  );

  const valuableTargets: Array<{ type: PieceSymbol; square: Square }> = [];
  for (const sq of attackedSquares) {
    const target = chess.get(sq);
    if (!target || target.color !== opp) continue;
    if (target.type === 'p') continue;
    const targetVal = PIECE_VALUES_CP[target.type];
    const isDefended = chess.isAttacked(sq, opp);
    if (target.type === 'k' || targetVal > attackerVal || !isDefended) {
      valuableTargets.push({ type: target.type, square: sq });
    }
  }

  if (valuableTargets.length >= 2) {
    return {
      attackerType: attacker.type,
      targets: valuableTargets.slice(0, 2),
    };
  }
  return null;
}

export interface HangingPieceInfo {
  type: PieceSymbol;
  square: Square;
}

export function detectHangingPiece(
  fenAfter: string,
  movedToSquare: string,
  moverSide: 'w' | 'b'
): HangingPieceInfo | null {
  const chess = safeCreateChess(fenAfter);
  const opp: 'w' | 'b' = moverSide === 'w' ? 'b' : 'w';

  // 1. Check the moved piece itself if it's non-pawn and undefended while attacked
  const movedPiece = chess.get(movedToSquare as Square);
  if (
    movedPiece &&
    movedPiece.color === moverSide &&
    movedPiece.type !== 'p' &&
    movedPiece.type !== 'k'
  ) {
    const attackedByOpp = chess.isAttacked(movedToSquare as Square, opp);
    const defendedByOwn = chess.isAttacked(movedToSquare as Square, moverSide);
    if (attackedByOpp && !defendedByOwn) {
      return { type: movedPiece.type, square: movedToSquare as Square };
    }
  }

  // 2. Check any other non-pawn friendly piece left undefended & attacked
  const board = chess.board();
  let worstHanging: HangingPieceInfo | null = null;
  let worstValue = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const sq = board[r][c];
      if (!sq || sq.color !== moverSide || sq.type === 'p' || sq.type === 'k') {
        continue;
      }
      const squareName = coordsToSquare(c, 7 - r);
      if (!squareName) continue;
      if (chess.isAttacked(squareName, opp) && !chess.isAttacked(squareName, moverSide)) {
        const val = PIECE_VALUES_CP[sq.type];
        if (val > worstValue) {
          worstValue = val;
          worstHanging = { type: sq.type, square: squareName };
        }
      }
    }
  }

  return worstHanging;
}

function simulatePvMaterialSwing(
  fen: string,
  pvSan: string[],
  perspectiveSide: 'w' | 'b',
  maxPlies = 5
): {
  netSwingCp: number;
  lostPiece: PieceSymbol | null;
  wonPiece: PieceSymbol | null;
} {
  const chess = safeCreateChess(fen);
  const startBal = getBoardMaterialBalanceCp(chess, perspectiveSide);
  let lastCapturedByOpp: PieceSymbol | null = null;
  let lastCapturedBySelf: PieceSymbol | null = null;

  for (const san of pvSan.slice(0, maxPlies)) {
    try {
      const m = chess.move(san);
      if (!m) break;
      if (m.captured) {
        if (m.color === perspectiveSide) {
          if (
            !lastCapturedBySelf ||
            PIECE_VALUES_CP[m.captured] > PIECE_VALUES_CP[lastCapturedBySelf]
          ) {
            lastCapturedBySelf = m.captured;
          }
        } else if (
          !lastCapturedByOpp ||
          PIECE_VALUES_CP[m.captured] > PIECE_VALUES_CP[lastCapturedByOpp]
        ) {
          lastCapturedByOpp = m.captured;
        }
      }
    } catch {
      break;
    }
  }

  const endBal = getBoardMaterialBalanceCp(chess, perspectiveSide);
  return {
    netSwingCp: endBal - startBal,
    lostPiece: endBal - startBal <= -100 ? lastCapturedByOpp : null,
    wonPiece: endBal - startBal >= 100 ? lastCapturedBySelf : null,
  };
}

export function formatPvDisplay(
  fenStart: string,
  pvSan: string[],
  maxMoves = 6
): string {
  if (pvSan.length === 0) return '';
  const chess = safeCreateChess(fenStart);
  const tokens: string[] = [];

  for (const san of pvSan.slice(0, maxMoves)) {
    const turn = chess.turn();
    const moveNum = chess.moveNumber();
    try {
      const m = chess.move(san);
      if (!m) break;
      if (turn === 'w') {
        tokens.push(`${moveNum}. ${m.san}`);
      } else if (tokens.length === 0) {
        tokens.push(`${moveNum}... ${m.san}`);
      } else {
        tokens.push(m.san);
      }
    } catch {
      break;
    }
  }

  return tokens.join(' ');
}

function getHeadlineVerdict(classification: MoveClassification): string {
  switch (classification) {
    case 'book':
      return 'книжный ход';
    case 'brilliant':
      return 'блестящий ход!!';
    case 'great':
      return 'отличный ход!';
    case 'best':
      return 'сильнейший ход';
    case 'excellent':
      return 'очень точный ход';
    case 'good':
      return 'хороший ход';
    case 'inaccuracy':
      return 'неточность';
    case 'mistake':
      return 'ошибка';
    case 'miss':
      return 'упущенный шанс';
    case 'blunder':
      return 'зевок';
  }
}

function formatMaterialWord(cpLoss: number, pieceHint: PieceSymbol | null): string {
  if (pieceHint) {
    return PIECE_NAME_ACC[pieceHint];
  }
  const abs = Math.abs(cpLoss);
  if (abs >= 800) return 'ферзя';
  if (abs >= 450) return 'ладью';
  if (abs >= 280) return 'фигуру';
  if (abs >= 160) return 'качество';
  return 'пешку';
}

export function analyzeTacticalMove(params: {
  moveNumber: number;
  side: 'w' | 'b';
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  bestMoveSan: string;
  playedRefutationPvSan: string[];
  bestPvSan: string[];
  evalBeforeWhiteCp: number;
  evalAfterWhiteCp: number;
  mateBeforeWhite: number | null;
  mateAfterWhite: number | null;
  classification: MoveClassification;
  sacrificedPiece?: PieceSymbol | null;
  sacrificeInfo?: {
    pieceType?: PieceSymbol | string;
    pieceSquare?: string;
    netLossCp?: number;
  } | null;
}): TacticalExplanation {
  const {
    moveNumber,
    side,
    san,
    to,
    fenBefore,
    fenAfter,
    bestMoveSan,
    playedRefutationPvSan,
    bestPvSan,
    evalBeforeWhiteCp,
    evalAfterWhiteCp,
    mateBeforeWhite,
    mateAfterWhite,
    classification,
    sacrificedPiece,
    sacrificeInfo,
  } = params;

  const prefix = side === 'w' ? `${moveNumber}.` : `${moveNumber}...`;
  const sign = side === 'w' ? 1 : -1;
  const headline = `${prefix} ${san} — ${getHeadlineVerdict(classification)}`;
  const pvDisplay = formatPvDisplay(
    classification === 'inaccuracy' ||
      classification === 'mistake' ||
      classification === 'miss' ||
      classification === 'blunder'
      ? fenBefore
      : fenAfter,
    classification === 'inaccuracy' ||
      classification === 'mistake' ||
      classification === 'miss' ||
      classification === 'blunder'
      ? bestPvSan
      : playedRefutationPvSan,
    6
  );

  const evalBeforeStr = formatEvalLabel(evalBeforeWhiteCp, mateBeforeWhite);
  const evalAfterStr = formatEvalLabel(evalAfterWhiteCp, mateAfterWhite);
  const mateBeforeMover = mateBeforeWhite !== null ? mateBeforeWhite * sign : null;
  const mateAfterMover = mateAfterWhite !== null ? mateAfterWhite * sign : null;

  // 1. Book move
  if (classification === 'book') {
    return {
      headline,
      reason: `Теоретическое продолжение (${prefix} ${san}), сохраняющее гармоничное развитие фигур.`,
      pvDisplay,
    };
  }

  // 2. Brilliant move (genuine sacrifice)
  if (classification === 'brilliant') {
    const pieceType = (sacrificeInfo?.pieceType ?? sacrificedPiece) as
      | PieceSymbol
      | undefined;
    const sacSquare = sacrificeInfo?.pieceSquare ?? to;
    const sacGen =
      pieceType && PIECE_NAME_GEN[pieceType]
        ? PIECE_NAME_GEN[pieceType]
        : 'фигуры';
    const ideaLine = formatPvDisplay(fenAfter, playedRefutationPvSan, 4);
    const evalAfterMoverCp = evalAfterWhiteCp * sign;
    const isEqualizing = Math.abs(evalAfterMoverCp) <= 65 && mateAfterMover === null;
    const ideaHint = ideaLine
      ? isEqualizing
        ? ` После ${ideaLine} удаётся отыграть материал и удержать позицию.`
        : ` Принятие жертвы ведёт к решающей атаке в варианте ${ideaLine}.`
      : isEqualizing
        ? ' Жертва позволяет отыграть материал и уравнять игру.'
        : ' Принятие жертвы ведёт к решающему перевесу.';
    return {
      headline,
      reason: `Блестящая жертва ${sacGen} на ${sacSquare}!${ideaHint}`,
      pvDisplay,
    };
  }

  // 3. Good / Great / Best / Excellent moves
  if (
    classification === 'great' ||
    classification === 'best' ||
    classification === 'excellent' ||
    classification === 'good'
  ) {
    const bestSim = simulatePvMaterialSwing(fenBefore, bestPvSan, side, 5);
    const fork = detectFork(fenAfter, to, side);
    if (fork) {
      const t1 = PIECE_NAME_ACC[fork.targets[0].type];
      const t2 = PIECE_NAME_ACC[fork.targets[1].type];
      return {
        headline,
        reason: `Создаёт двойной удар (вилку) на ${t1} (${fork.targets[0].square}) и ${t2} (${fork.targets[1].square})!`,
        pvDisplay,
      };
    }

    if (mateAfterMover !== null && mateAfterMover > 0) {
      return {
        headline,
        reason: `Форсирует мат в ${mateAfterMover} ход(а) и не оставляет сопернику защиты.`,
        pvDisplay,
      };
    }

    if (classification === 'great' && bestSim.netSwingCp >= 150) {
      const matWord = formatMaterialWord(bestSim.netSwingCp, bestSim.wonPiece);
      const lineStr = formatPvDisplay(fenBefore, bestPvSan, 4);
      const checkPrefix = san.includes('+') ? 'Шах с выигрышем' : 'Выигрывает';
      return {
        headline,
        reason: lineStr
          ? `Единственный сильнейший ход! ${checkPrefix} ${matWord} в варианте ${lineStr}.`
          : `Единственный сильнейший ход! ${checkPrefix} ${matWord} (${evalAfterStr}).`,
        pvDisplay,
      };
    }

    if (bestSim.netSwingCp >= 180 && classification === 'best') {
      const matWord = formatMaterialWord(bestSim.netSwingCp, bestSim.wonPiece);
      const lineStr = formatPvDisplay(fenBefore, bestPvSan, 4);
      return {
        headline,
        reason: lineStr
          ? `Выигрывает ${matWord} в варианте ${lineStr}.`
          : `Позволяет выиграть ${matWord} и закрепить перевес.`,
        pvDisplay,
      };
    }

    if (san.includes('+')) {
      return {
        headline,
        reason:
          classification === 'great'
            ? `Единственный точный шах, перехватывающий инициативу (${evalAfterStr}).`
            : `Энергичный шах, усиливающий давление на позицию короля (${evalAfterStr}).`,
        pvDisplay,
      };
    }

    if (classification === 'great') {
      return {
        headline,
        reason: `Единственный ход, удерживающий позицию — другие продолжения уступают слишком много (${evalAfterStr}).`,
        pvDisplay,
      };
    }
    if (classification === 'best') {
      return {
        headline,
        reason: `Точнейшее решение по оценке движка (${evalAfterStr}), сохраняющее максимальный контроль над позицией.`,
        pvDisplay,
      };
    }
    if (classification === 'excellent') {
      return {
        headline,
        reason: `Сильный практичный ход (${evalAfterStr}), почти не уступающий первой линии ${bestMoveSan}.`,
        pvDisplay,
      };
    }
    return {
      headline,
      reason: `Надёжный игровой ход (${evalAfterStr}). Альтернатива движка — ${bestMoveSan}.`,
      pvDisplay,
    };
  }

  // 4. Mistakes / Misses / Inaccuracies / Blunders
  if (mateAfterMover !== null && mateAfterMover < 0) {
    const refStr = formatPvDisplay(fenAfter, playedRefutationPvSan, 4);
    return {
      headline,
      reason: `Этот ход допускает форсированный мат в ${Math.abs(mateAfterMover)} ход(а)${
        refStr ? ` после ${refStr}` : ''
      }. Необходимо было играть ${bestMoveSan}.`,
      pvDisplay,
    };
  }

  if (
    mateBeforeMover !== null &&
    mateBeforeMover > 0 &&
    (mateAfterMover === null || mateAfterMover <= 0)
  ) {
    const winStr = formatPvDisplay(fenBefore, bestPvSan, 4);
    return {
      headline,
      reason: `Упущен форсированный мат в ${mateBeforeMover} ход(а) через ${bestMoveSan}${
        winStr ? ` (${winStr})` : ''
      }!`,
      pvDisplay,
    };
  }

  // Check if opponent's reply wins material in refutation PV
  const refutationSim = simulatePvMaterialSwing(
    fenAfter,
    playedRefutationPvSan,
    side,
    5
  );
  const hanging = detectHangingPiece(fenAfter, to, side);

  if (refutationSim.netSwingCp <= -150) {
    const lostWord = formatMaterialWord(
      refutationSim.netSwingCp,
      refutationSim.lostPiece ?? hanging?.type ?? null
    );
    const refStr = formatPvDisplay(fenAfter, playedRefutationPvSan, 4);
    if (hanging) {
      return {
        headline,
        reason: `Подставляет ${PIECE_NAME_ACC[hanging.type]} на ${hanging.square}${
          refStr ? ` — после ${refStr} соперник остаётся с лишним материалом` : ''
        }. Сильнее было ${bestMoveSan}.`,
        pvDisplay,
      };
    }
    return {
      headline,
      reason: `Теряет ${lostWord}${
        refStr ? ` в варианте ${refStr}` : ''
      }. Точнее было ${bestMoveSan}.`,
      pvDisplay,
    };
  }

  if (hanging) {
    return {
      headline,
      reason: `Оставляет без защиты ${PIECE_NAME_ACC[hanging.type]} на ${hanging.square}. Лучше было ${bestMoveSan}.`,
      pvDisplay,
    };
  }

  // Check if the best move would have won material or created a fork
  const bestSim = simulatePvMaterialSwing(fenBefore, bestPvSan, side, 5);
  if (bestSim.netSwingCp >= 180) {
    const wonWord = formatMaterialWord(bestSim.netSwingCp, bestSim.wonPiece);
    const winStr = formatPvDisplay(fenBefore, bestPvSan, 4);
    return {
      headline,
      reason: `Ход ${bestMoveSan} выигрывал ${wonWord}${
        winStr ? ` (${winStr})` : ''
      }, тогда как ${san} упускает перевес.`,
      pvDisplay,
    };
  }

  // Check if opponent's refutation includes a fork
  if (playedRefutationPvSan.length > 0) {
    const oppChess = safeCreateChess(fenAfter);
    try {
      const oppMove = oppChess.move(playedRefutationPvSan[0]);
      if (oppMove) {
        const oppFork = detectFork(oppChess.fen(), oppMove.to, oppMove.color);
        if (oppFork) {
          const t1 = PIECE_NAME_ACC[oppFork.targets[0].type];
          const t2 = PIECE_NAME_ACC[oppFork.targets[1].type];
          return {
            headline,
            reason: `Допускает тактический ответ ${oppMove.san} с вилкой на ${t1} и ${t2}. Сильнее было ${bestMoveSan}.`,
            pvDisplay,
          };
        }
      }
    } catch {
      // ignore invalid SAN
    }
  }

  if (classification === 'miss') {
    return {
      headline,
      reason: `Соперник ошибся, но ${san} упускает решающий шанс (${evalAfterStr} вместо ${evalBeforeStr}). Выигрывало ${bestMoveSan}.`,
      pvDisplay,
    };
  }

  if (classification === 'inaccuracy') {
    return {
      headline,
      reason: `Передает инициативу сопернику (${evalAfterStr} вместо ${evalBeforeStr}). Точнее было ${bestMoveSan}.`,
      pvDisplay,
    };
  }

  if (classification === 'mistake') {
    return {
      headline,
      reason: `Ослабляет позицию и ухудшает оценку с ${evalBeforeStr} до ${evalAfterStr}. Сильнее было ${bestMoveSan}.`,
      pvDisplay,
    };
  }

  return {
    headline,
    reason: `Критически ухудшает позицию (${evalAfterStr} вместо ${evalBeforeStr}). Необходимо было играть ${bestMoveSan}.`,
    pvDisplay,
  };
}
