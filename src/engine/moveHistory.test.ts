import { describe, expect, it } from 'vitest';
import { buildPositionHistory } from './moveHistory';

describe('buildPositionHistory', () => {
  it('reconstructs White repertoire frames up to targetPly without leaking future moves', () => {
    // 1. d4 d5 2. c4 e6 3. Nc3 Nf6
    const moves = ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'];
    const targetPly = 4; // up to 2... e6

    const frames = buildPositionHistory(moves, targetPly);
    expect(frames).toHaveLength(5); // plies 0, 1, 2, 3, 4

    // Frame 0: Start position
    expect(frames[0].ply).toBe(0);
    expect(frames[0].fen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(frames[0].lastMove).toBeUndefined();
    expect(frames[0].san).toBeUndefined();

    // Frame 1: 1. d4
    expect(frames[1].ply).toBe(1);
    expect(frames[1].san).toBe('d4');
    expect(frames[1].lastMove).toEqual(['d2', 'd4']);
    expect(frames[1].side).toBe('w');
    expect(frames[1].moveNumber).toBe(1);

    // Frame 4: 2... e6
    expect(frames[4].ply).toBe(4);
    expect(frames[4].san).toBe('e6');
    expect(frames[4].lastMove).toEqual(['e7', 'e6']);
    expect(frames[4].side).toBe('b');
    expect(frames[4].moveNumber).toBe(2);

    // Anti-spoiler guarantee: No frame for Nc3 (ply 5) or Nf6 (ply 6)
    expect(frames.some((f) => f.san === 'Nc3' || f.san === 'Nf6')).toBe(false);
  });

  it('reconstructs Black repertoire frames (Sicilian) up to targetPly', () => {
    // 1. e4 c5 2. Nf3 d6
    const moves = ['e4', 'c5', 'Nf3', 'd6'];
    const targetPly = 2; // up to 1... c5

    const frames = buildPositionHistory(moves, targetPly);
    expect(frames).toHaveLength(3); // plies 0, 1, 2

    expect(frames[1].san).toBe('e4');
    expect(frames[1].lastMove).toEqual(['e2', 'e4']);

    expect(frames[2].san).toBe('c5');
    expect(frames[2].lastMove).toEqual(['c7', 'c5']);
    expect(frames[2].side).toBe('b');

    // Anti-spoiler check
    expect(frames.some((f) => f.san === 'Nf3' || f.san === 'd6')).toBe(false);
  });

  it('handles targetPly = 0 (only initial position)', () => {
    const moves = ['e4', 'e5'];
    const frames = buildPositionHistory(moves, 0);
    expect(frames).toHaveLength(1);
    expect(frames[0].ply).toBe(0);
    expect(frames[0].lastMove).toBeUndefined();
  });

  it('gracefully clamps if targetPly exceeds moves length', () => {
    const moves = ['d4', 'd5'];
    const frames = buildPositionHistory(moves, 10);
    expect(frames).toHaveLength(3); // plies 0, 1, 2
  });
});
