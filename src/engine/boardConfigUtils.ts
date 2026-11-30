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
