import { describe, expect, it } from 'vitest';
import {
  classifyUnexpectedMove,
  clearEvalCache,
  diagnoseUnexpectedMove,
  PLAYABLE_THRESHOLD_CP,
  STRONG_EQUIVALENT_CP,
} from './moveDiagnostics';

describe('moveDiagnostics thresholds (strong_equivalent / playable_alternative / blunder)', () => {
  it('classifies <= 35cp as strong_equivalent, 36-60cp as playable_alternative, and > 60cp as blunder', () => {
    expect(STRONG_EQUIVALENT_CP).toBe(35);
    expect(PLAYABLE_THRESHOLD_CP).toBe(60);

    expect(classifyUnexpectedMove(35, 20)).toEqual({
      kind: 'alternative',
      tier: 'strong_equivalent',
      evalDropCp: 15,
    });
    expect(classifyUnexpectedMove(50, 15)).toEqual({
      kind: 'alternative',
      tier: 'strong_equivalent',
      evalDropCp: 35,
    });
    expect(classifyUnexpectedMove(50, 14)).toEqual({
      kind: 'alternative',
      tier: 'playable_alternative',
      evalDropCp: 36,
    });
    expect(classifyUnexpectedMove(80, 20)).toEqual({
      kind: 'alternative',
      tier: 'playable_alternative',
      evalDropCp: 60,
    });
    expect(classifyUnexpectedMove(80, 19)).toEqual({
      kind: 'blunder',
      evalDropCp: 61,
    });

    // Flexible threshold (35cp) treats 36cp drop as blunder
    expect(classifyUnexpectedMove(50, 14, STRONG_EQUIVALENT_CP)).toEqual({
      kind: 'blunder',
      evalDropCp: 36,
    });
  });

  it('classifies Black moves symmetrically (negative scoreCp is better for Black)', () => {
    // Black expected eval: -40cp, played eval: -20cp -> 20cp loss (strong_equivalent)
    expect(classifyUnexpectedMove(-40, -20, PLAYABLE_THRESHOLD_CP, 'black')).toEqual({
      kind: 'alternative',
      tier: 'strong_equivalent',
      evalDropCp: 20,
    });

    // Black expected eval: -40cp, played eval: +50cp -> 90cp loss (blunder)
    expect(classifyUnexpectedMove(-40, 50, PLAYABLE_THRESHOLD_CP, 'black')).toEqual({
      kind: 'blunder',
      evalDropCp: 90,
    });
  });

  it('returns a valid live diagnosis for Black blunders', async () => {
    clearEvalCache();
    // 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 b5 5. Bb3 Nf6 — suppose Black plays 5... Qh4?? (loses Queen to Nxh4!)
    const preFen =
      'r1bqkbnr/2pp1ppp/p1n5/1p2p3/4P3/1B3N2/PPPP1PPP/RNBQK2R b KQkq - 1 5';
    const afterBlunderFen =
      'r1b1kbnr/2pp1ppp/p1n5/1p2p3/4P2q/1B3N2/PPPP1PPP/RNBQK2R w KQkq - 2 6';

    const diag = await diagnoseUnexpectedMove(
      preFen,
      afterBlunderFen,
      'Nf6',
      undefined,
      'black'
    );
    expect(diag.kind).toBe('blunder');
    expect(diag.evalDropCp).toBeGreaterThan(60);
    expect(diag.refutationSan).toBeTruthy();
  });

  it('returns a valid live diagnosis with refutation SAN when blundering material', async () => {
    clearEvalCache();
    const preFen =
      'rnbqkb1r/ppp2ppp/5n2/3p4/3P4/2N5/PP2PPPP/R1BQKBNR w KQkq - 0 5';
    const afterBlunderFen =
      'rnbqkb1r/ppp2ppp/5n2/3N4/3P4/8/PP2PPPP/R1BQKBNR b KQkq - 0 5';

    const diag = await diagnoseUnexpectedMove(
      preFen,
      afterBlunderFen,
      'Bg5'
    );
    expect(diag.kind).toBe('blunder');
    expect(diag.evalDropCp).toBeGreaterThan(60);
    expect(diag.refutationSan).toBeTruthy();
  });
});
