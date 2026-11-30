import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  buildAutoShapesSignature,
  buildBoardStateSignature,
  getSquareBadgePosition,
} from './boardConfigUtils';
import { getLegalDests, getTurnColorFromFen } from './openingGraph';

describe('boardConfigUtils (v0.14.5)', () => {
  it('produces identical board signatures across timer re-renders when fen/dests/interactive do not change', () => {
    const chess = new Chess();
    chess.move('d4');
    chess.move('d5');
    const fen = chess.fen();

    const destsA = getLegalDests(fen);
    const destsB = getLegalDests(fen);

    const sigA = buildBoardStateSignature({
      fen,
      orientation: 'white',
      turnColor: getTurnColorFromFen(fen),
      isInteractive: true,
      movableColor: 'white',
      dests: destsA,
      lastMove: ['d7', 'd5'],
      check: false,
    });

    const sigB = buildBoardStateSignature({
      fen,
      orientation: 'white',
      turnColor: getTurnColorFromFen(fen),
      isInteractive: true,
      movableColor: 'white',
      dests: destsB,
      lastMove: ['d7', 'd5'],
      check: false,
    });

    expect(sigA).toBe(sigB);

    const shapesSigA = buildAutoShapesSignature([
      { orig: 'c2', dest: 'c4', brush: 'green' },
    ]);
    const shapesSigB = buildAutoShapesSignature([
      { orig: 'c2', dest: 'c4', brush: 'green' },
    ]);
    expect(shapesSigA).toBe(shapesSigB);
  });

  it('changes board signature when interactive transitions false -> true for both White and Black', () => {
    const whiteChess = new Chess();
    const whiteFen = whiteChess.fen();
    const whiteDests = getLegalDests(whiteFen);

    const whiteLockedSig = buildBoardStateSignature({
      fen: whiteFen,
      orientation: 'white',
      turnColor: 'white',
      isInteractive: false,
      movableColor: undefined,
      dests: new Map(),
    });
    const whiteUnlockedSig = buildBoardStateSignature({
      fen: whiteFen,
      orientation: 'white',
      turnColor: 'white',
      isInteractive: true,
      movableColor: 'white',
      dests: whiteDests,
    });
    expect(whiteLockedSig).not.toBe(whiteUnlockedSig);
    expect(whiteDests.get('c2')).toContain('c4');

    const blackChess = new Chess();
    blackChess.move('e4');
    blackChess.move('c5');
    blackChess.move('Nf3');
    const blackFen = blackChess.fen();
    const blackDests = getLegalDests(blackFen);

    const blackLockedSig = buildBoardStateSignature({
      fen: blackFen,
      orientation: 'black',
      turnColor: 'black',
      isInteractive: false,
      movableColor: undefined,
      dests: new Map(),
    });
    const blackUnlockedSig = buildBoardStateSignature({
      fen: blackFen,
      orientation: 'black',
      turnColor: 'black',
      isInteractive: true,
      movableColor: 'black',
      dests: blackDests,
    });
    expect(blackLockedSig).not.toBe(blackUnlockedSig);
    expect(blackDests.get('d7')).toContain('d6');
  });

  it('computes accurate on-square badge percentages for white and black orientations', () => {
    expect(getSquareBadgePosition('a1', 'white')).toEqual({ rightPct: 12.5, topPct: 87.5 });
    expect(getSquareBadgePosition('h8', 'white')).toEqual({ rightPct: 100, topPct: 0 });
    expect(getSquareBadgePosition('g4', 'white')).toEqual({ rightPct: 87.5, topPct: 50 });
    expect(getSquareBadgePosition('b5', 'white')).toEqual({ rightPct: 25, topPct: 37.5 });

    expect(getSquareBadgePosition('a1', 'black')).toEqual({ rightPct: 100, topPct: 0 });
    expect(getSquareBadgePosition('h8', 'black')).toEqual({ rightPct: 12.5, topPct: 87.5 });
    expect(getSquareBadgePosition('g4', 'black')).toEqual({ rightPct: 25, topPct: 37.5 });
    expect(getSquareBadgePosition('b5', 'black')).toEqual({ rightPct: 87.5, topPct: 50 });
  });
});
