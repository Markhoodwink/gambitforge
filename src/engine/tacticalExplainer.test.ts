import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  analyzeTacticalMove,
  detectFork,
  detectHangingPiece,
} from './tacticalExplainer';

describe('tacticalExplainer (v0.18.0)', () => {
  it('detects knight forks on king and rook/queen', () => {
    // White knight on c7 forks Black king on e8 and Black rook on a8
    const fen = 'r3k3/2N5/8/8/8/8/8/4K3 b q - 0 1';
    const fork = detectFork(fen, 'c7', 'w');
    expect(fork).not.toBeNull();
    expect(fork!.attackerType).toBe('n');
    const squares = fork!.targets.map((t) => t.square).sort();
    expect(squares).toEqual(['a8', 'e8']);
  });

  it('detects hanging undefended pieces left en prise', () => {
    // White bishop on g5 is attacked by Black queen on e7 and undefended
    const fen = '4k3/4q3/8/6B1/8/8/8/4K3 b - - 0 1';
    const hanging = detectHangingPiece(fen, 'g5', 'w');
    expect(hanging).not.toBeNull();
    expect(hanging!.type).toBe('b');
    expect(hanging!.square).toBe('g5');
  });

  it('explains missed forced mate in Russian', () => {
    const startFen = '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 25';
    const chess = new Chess(startFen);
    const move = chess.move('Kf1');
    expect(move).not.toBeNull();

    const exp = analyzeTacticalMove({
      moveNumber: 25,
      side: 'w',
      san: move!.san,
      from: move!.from,
      to: move!.to,
      fenBefore: startFen,
      fenAfter: chess.fen(),
      bestMoveSan: 'Re8#',
      playedRefutationPvSan: ['h6'],
      bestPvSan: ['Re8#'],
      evalBeforeWhiteCp: 900,
      evalAfterWhiteCp: 120,
      mateBeforeWhite: 1,
      mateAfterWhite: null,
      classification: 'miss',
    });

    expect(exp.headline).toContain('25. Kf1');
    expect(exp.reason).toContain('форсированный мат');
    expect(exp.reason).toContain('Re8#');
  });

  it('explains hanging material loss in refutation PV', () => {
    const fenBefore = '5k2/1p6/8/8/2B5/8/8/4K3 w - - 0 20';
    const exp = analyzeTacticalMove({
      moveNumber: 20,
      side: 'w',
      san: 'Bg8',
      from: 'c4',
      to: 'g8',
      fenBefore,
      fenAfter: '5kB1/1p6/8/8/8/8/8/4K3 b - - 1 20',
      bestMoveSan: 'Bd5',
      playedRefutationPvSan: ['Kxg8'],
      bestPvSan: ['Bd5'],
      evalBeforeWhiteCp: 320,
      evalAfterWhiteCp: 0,
      mateBeforeWhite: null,
      mateAfterWhite: null,
      classification: 'blunder',
    });

    expect(exp.headline).toContain('зевок');
    expect(exp.reason).toContain('слона');
    expect(exp.reason).toContain('g8');
    expect(exp.reason).toContain('Bd5');
  });

  it('explains genuine brilliant sacrifice in Russian', () => {
    const fenBefore = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const fenAfter = 'r1bqk1nr/pppp1Bpp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 4';
    const exp = analyzeTacticalMove({
      moveNumber: 4,
      side: 'w',
      san: 'Bxf7+',
      from: 'c4',
      to: 'f7',
      fenBefore,
      fenAfter,
      bestMoveSan: 'Bxf7+',
      playedRefutationPvSan: ['Kxf7', 'Nxe5+'],
      bestPvSan: ['Bxf7+', 'Kxf7', 'Nxe5+'],
      evalBeforeWhiteCp: 140,
      evalAfterWhiteCp: 140,
      mateBeforeWhite: null,
      mateAfterWhite: null,
      classification: 'brilliant',
      sacrificedPiece: 'b',
    });

    expect(exp.headline).toContain('блестящий ход!!');
    expect(exp.reason).toContain('Блестящая жертва слона');
    expect(exp.reason).toContain('f7');
  });
});
