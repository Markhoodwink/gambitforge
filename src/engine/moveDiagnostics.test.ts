import { describe, expect, it } from 'vitest';
import {
  classifyUnexpectedMove,
  clearEvalCache,
  diagnoseUnexpectedMove,
} from './moveDiagnostics';

describe('moveDiagnostics playable alternative vs blunder', () => {
  it('classifies evalDropCp <= 40 as playable alternative and > 40 as blunder', () => {
    expect(classifyUnexpectedMove(35, 20)).toEqual({
      kind: 'alternative',
      evalDropCp: 15,
    });
    expect(classifyUnexpectedMove(50, 10)).toEqual({
      kind: 'alternative',
      evalDropCp: 40,
    });
    expect(classifyUnexpectedMove(50, 9)).toEqual({
      kind: 'blunder',
      evalDropCp: 41,
    });
    expect(classifyUnexpectedMove(80, -90)).toEqual({
      kind: 'blunder',
      evalDropCp: 170,
    });
  });

  it('returns a valid live diagnosis with refutation SAN when blundering material', async () => {
    clearEvalCache();
    // QGD 3... Be7 position after 4... exd5; White blunders 5. Nxd5? leaving knight hanging or similar
    // Use QGA Classical move 6: after 5... c5, White plays 6. Qa4+? vs hanging queen
    // Simple clear material blunder: 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 -> 5. Qa4+? vs 5. Nxd5?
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
    expect(diag.evalDropCp).toBeGreaterThan(40);
    expect(diag.refutationSan).toBeTruthy();
  });
});
