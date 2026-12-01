import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { safeCreateChess } from './chessUtils';

export const SEE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 300,
  b: 300,
  r: 500,
  q: 900,
  k: 20000,
};

function withTurn(fen: string, turn: 'w' | 'b'): Chess | null {
  const base = safeCreateChess(fen);
  if (base.turn() === turn) {
    return base;
  }
  const parts = base.fen().trim().split(/\s+/);
  if (parts.length < 4) return null;
  parts[1] = turn;
  parts[3] = '-';
  try {
    return new Chess(parts.join(' '));
  } catch {
    return null;
  }
}

function pickLeastValuableCapture(chess: Chess, targetSquare: Square) {
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.to === targetSquare);
  if (captures.length === 0) return null;

  captures.sort((a, b) => {
    const va = SEE_VALUES[a.piece] ?? 0;
    const vb = SEE_VALUES[b.piece] ?? 0;
    if (va !== vb) return va - vb;
    // Prefer queen promotion if pawn promotion, otherwise deterministic order
    const pa = a.promotion ? SEE_VALUES[a.promotion] ?? 0 : 0;
    const pb = b.promotion ? SEE_VALUES[b.promotion] ?? 0 : 0;
    return pb - pa;
  });
  return captures[0];
}

/**
 * Computes Static Exchange Evaluation (SEE) for `attackerColor` initiating captures on `targetSquare`.
 * Returns net centipawn gain for `attackerColor` assuming optimal minimax recapture sequence (> 0 means winning capture).
 */
export function computeSquareSee(
  fen: string,
  targetSquare: Square,
  attackerColor: 'w' | 'b'
): number {
  const sim = withTurn(fen, attackerColor);
  if (!sim) return 0;

  const targetPiece = sim.get(targetSquare);
  if (!targetPiece || targetPiece.color === attackerColor) {
    return 0;
  }

  const firstMove = pickLeastValuableCapture(sim, targetSquare);
  if (!firstMove) return 0;

  const firstPromoBonus = firstMove.promotion
    ? (SEE_VALUES[firstMove.promotion] ?? 0) - SEE_VALUES.p
    : 0;
  const gain: number[] = [(SEE_VALUES[targetPiece.type] ?? 0) + firstPromoBonus];
  let standingValue =
    SEE_VALUES[(firstMove.promotion as PieceSymbol | undefined) ?? firstMove.piece] ??
    0;

  if (!sim.move(firstMove)) {
    return 0;
  }

  // Max 32 plies safety cap on one square
  for (let d = 1; d < 32; d += 1) {
    const reply = pickLeastValuableCapture(sim, targetSquare);
    if (!reply) break;

    const promoBonus = reply.promotion
      ? (SEE_VALUES[reply.promotion] ?? 0) - SEE_VALUES.p
      : 0;
    gain.push(standingValue + promoBonus - gain[d - 1]);
    standingValue =
      SEE_VALUES[(reply.promotion as PieceSymbol | undefined) ?? reply.piece] ?? 0;

    if (!sim.move(reply)) break;
  }

  for (let d = gain.length - 1; d >= 1; d -= 1) {
    gain[d - 1] = -Math.max(-gain[d - 1], gain[d]);
  }

  return gain[0] === 0 ? 0 : gain[0];
}

/**
 * Simulates opponent capturing the friendly piece on `pieceSquare` with their least-valuable
 * legal attacker, then checks whether the mover has an immediate counter-capture (e.g. 16... Rxb7)
 * winning a higher-value enemy piece or reducing the net material deficit below 150 cp.
 */
function getCase2NetDeficitCp(
  fenAfter: string,
  pieceSquare: Square,
  pieceType: PieceSymbol,
  moverColor: 'w' | 'b'
): number | null {
  const sim = safeCreateChess(fenAfter);
  const oppCapture = pickLeastValuableCapture(sim, pieceSquare);
  if (!oppCapture) return null;

  const oppPromoBonus = oppCapture.promotion
    ? (SEE_VALUES[oppCapture.promotion] ?? 0) - SEE_VALUES.p
    : 0;
  const oppGain = (SEE_VALUES[pieceType] ?? 0) + oppPromoBonus;

  if (!sim.move(oppCapture)) return null;

  const fenAfterOppCapture = sim.fen();
  const checkedTargets = new Set<Square>();
  let bestImmediateCounterSee = 0;

  for (const reply of sim.moves({ verbose: true })) {
    if (!reply.captured || checkedTargets.has(reply.to)) continue;
    checkedTargets.add(reply.to);

    const counterSee = computeSquareSee(fenAfterOppCapture, reply.to, moverColor);
    if (reply.to !== pieceSquare) {
      const targetPiece = sim.get(reply.to);
      // Immediate positive-SEE counter-capture of a strictly higher-value enemy piece (e.g. Queen vs Bishop)
      if (
        targetPiece &&
        (SEE_VALUES[targetPiece.type] ?? 0) > (SEE_VALUES[pieceType] ?? 0) &&
        counterSee > 0
      ) {
        return 0;
      }
    }
    if (counterSee > bestImmediateCounterSee) {
      bestImmediateCounterSee = counterSee;
    }
  }

  return oppGain - bestImmediateCounterSee;
}

export interface GenuineSacrificeResult {
  isSacrifice: boolean;
  pieceType?: PieceSymbol;
  pieceSquare?: Square;
  netLossCp: number;
  isCase2?: boolean;
}

export function detectGenuineSacrifice(
  fenBefore: string,
  fenAfter: string,
  playedMove: {
    from: Square;
    to: Square;
    piece: PieceSymbol | string;
    captured?: PieceSymbol | string;
  }
): GenuineSacrificeResult {
  const chessBefore = safeCreateChess(fenBefore);
  if (chessBefore.moves().length < 2) {
    return { isSacrifice: false, netLossCp: 0 };
  }

  const chessAfter = safeCreateChess(fenAfter);
  const opponentColor: 'w' | 'b' = chessAfter.turn();
  const moverColor: 'w' | 'b' = opponentColor === 'w' ? 'b' : 'w';

  // Case 1: Active piece sacrifice (the moved non-pawn, non-king piece itself)
  if (playedMove.piece !== 'p' && playedMove.piece !== 'k') {
    const oppSeeOnTo = computeSquareSee(fenAfter, playedMove.to, opponentColor);
    const capturedVal = playedMove.captured
      ? (SEE_VALUES[playedMove.captured as PieceSymbol] ?? 0)
      : 0;
    const netLossCp = oppSeeOnTo - capturedVal;

    if (netLossCp >= 150) {
      return {
        isSacrifice: true,
        pieceType: playedMove.piece as PieceSymbol,
        pieceSquare: playedMove.to,
        netLossCp,
        isCase2: false,
      };
    }
  }

  // Case 2: Counter-sacrifice (leaving another friendly non-pawn piece en prise)
  const isActiveCounter =
    Boolean(playedMove.captured) ||
    chessAfter.inCheck() ||
    playedMove.piece !== 'p';

  const board = chessAfter.board();
  let bestCase2: GenuineSacrificeResult | null = null;

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const sq = board[r][c];
      if (
        !sq ||
        sq.color !== moverColor ||
        sq.type === 'p' ||
        sq.type === 'k' ||
        sq.square === playedMove.to
      ) {
        continue;
      }

      const oppSeeAfter = computeSquareSee(fenAfter, sq.square, opponentColor);
      if (oppSeeAfter < 200) continue;

      const oppSeeBefore = computeSquareSee(fenBefore, sq.square, opponentColor);
      const seeIncrease = oppSeeAfter - Math.max(0, oppSeeBefore);

      // Must either become hanging because of this move (>=200cp increase)
      // or already be hanging and mover plays an active counter-attacking move (not a quiet pawn push)
      if (seeIncrease >= 200 || (oppSeeAfter >= 200 && isActiveCounter)) {
        const netDeficit = getCase2NetDeficitCp(
          fenAfter,
          sq.square,
          sq.type,
          moverColor
        );
        if (netDeficit === null || netDeficit < 150) {
          continue;
        }

        const effectiveLoss = Math.min(oppSeeAfter, netDeficit);
        if (!bestCase2 || effectiveLoss > bestCase2.netLossCp) {
          bestCase2 = {
            isSacrifice: true,
            pieceType: sq.type,
            pieceSquare: sq.square,
            netLossCp: effectiveLoss,
            isCase2: true,
          };
        }
      }
    }
  }

  if (bestCase2) {
    return bestCase2;
  }

  return { isSacrifice: false, netLossCp: 0 };
}
