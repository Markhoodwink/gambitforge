import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';

export interface PositionHistoryFrame {
  ply: number;
  fen: string;
  lastMove?: [Key, Key];
  san?: string;
  moveNumber: number;
  side: 'w' | 'b';
}

/**
 * Reconstructs chess board positions from move 1 (startpos, ply 0) up to targetPly.
 * Strict anti-spoiler guarantee: never includes or calculates frames beyond targetPly.
 */
export function buildPositionHistory(
  branchMovesSan: string[],
  targetPly: number
): PositionHistoryFrame[] {
  const chess = new Chess();
  const safeTargetPly = Math.max(0, Math.min(targetPly, branchMovesSan.length));

  const frames: PositionHistoryFrame[] = [
    {
      ply: 0,
      fen: chess.fen(),
      moveNumber: 1,
      side: 'w',
    },
  ];

  for (let p = 1; p <= safeTargetPly; p += 1) {
    const san = branchMovesSan[p - 1];
    if (!san) break;
    try {
      const mv = chess.move(san);
      if (!mv) break;
      frames.push({
        ply: p,
        fen: chess.fen(),
        lastMove: [mv.from as Key, mv.to as Key],
        san: mv.san,
        moveNumber: Math.floor((p - 1) / 2) + 1,
        side: mv.color as 'w' | 'b',
      });
    } catch {
      break;
    }
  }

  return frames;
}
