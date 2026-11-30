import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';

export function buildDestsSignature(dests: cg.Dests): string {
  if (dests.size === 0) return '';
  const entries: string[] = [];
  for (const [orig, targets] of dests.entries()) {
    entries.push(`${orig}:${targets.join(',')}`);
  }
  entries.sort();
  return entries.join(';');
}

export function buildBoardStateSignature({
  fen,
  orientation,
  turnColor,
  isInteractive,
  movableColor,
  dests,
  lastMove,
  check,
}: {
  fen: string;
  orientation: cg.Color;
  turnColor: cg.Color;
  isInteractive: boolean;
  movableColor?: cg.Color;
  dests: cg.Dests;
  lastMove?: cg.Key[];
  check?: cg.Color | boolean;
}): string {
  return [
    fen,
    orientation,
    turnColor,
    isInteractive ? '1' : '0',
    movableColor ?? '',
    lastMove ? lastMove.join('-') : '',
    String(check ?? false),
    isInteractive ? buildDestsSignature(dests) : '',
  ].join('|');
}

export function buildAutoShapesSignature(shapes: DrawShape[]): string {
  if (shapes.length === 0) return '';
  return shapes
    .map((s) => `${s.orig}>${s.dest ?? ''}:${s.brush ?? ''}`)
    .join(';');
}

const BOARD_FILES = 'abcdefgh';

export function getSquareBadgePosition(
  square: string,
  orientation: cg.Color
): { rightPct: number; topPct: number } | null {
  if (square.length < 2) return null;
  const fileIdx = BOARD_FILES.indexOf(square[0]);
  const rankIdx = Number(square[1]) - 1;
  if (fileIdx < 0 || fileIdx > 7 || Number.isNaN(rankIdx) || rankIdx < 0 || rankIdx > 7) {
    return null;
  }

  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const rowFromTop = orientation === 'white' ? 7 - rankIdx : rankIdx;

  return {
    rightPct: (col + 1) * 12.5,
    topPct: rowFromTop * 12.5,
  };
}
