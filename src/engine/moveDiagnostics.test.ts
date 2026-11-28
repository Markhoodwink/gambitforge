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
