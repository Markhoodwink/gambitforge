import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { computeSquareSee, detectGenuineSacrifice } from './see';

describe('Static Exchange Evaluation (SEE) & detectGenuineSacrifice (v0.18.1)', () => {
  it('returns 0 SEE for 12. a4 where Bg5 is defended by Nf3 and Qd2 against Nf7', () => {
    // 11... Qc7 12. a4: Bg5 defended twice (Nf3, Qd2), attacked once (Nf7)
    const fenBefore =
      'r1b2rk1/ppq1bppp/2p2n2/6B1/3P4/2N2N2/PPPQ1PPP/R3KB1R w KQ - 4 12';
    // Move f6 knight to f7? Wait: put knight on f7 so it attacks g5
    const chessBefore = new Chess(fenBefore);
    chessBefore.remove('f6');
    chessBefore.put({ type: 'n', color: 'b' }, 'f7');
    const beforeFenFixed = chessBefore.fen();

    const chessAfter = new Chess(beforeFenFixed);
    const move = chessAfter.move('a4');
    expect(move).not.toBeNull();

    const seeG5 = computeSquareSee(chessAfter.fen(), 'g5', 'b');
    expect(seeG5).toBe(0);

    const sac = detectGenuineSacrifice(beforeFenFixed, chessAfter.fen(), {
      from: move!.from,
      to: move!.to,
      piece: move!.piece,
      captured: move!.captured,
    });
    expect(sac.isSacrifice).toBe(false);
  });

  it('returns negative SEE (-200) for 17. Ne7+ where Black loses the exchange on e7', () => {
    // Ne7+ attacked by Re8, defended by Bf6 (Black would lose Rook for Knight: SEE = -200)
    const fenBefore = '4r1k1/5ppp/5B2/3N4/8/8/5PPP/6K1 w - - 0 17';
    const chessAfter = new Chess(fenBefore);
    const move = chessAfter.move('Ne7+');
    expect(move).not.toBeNull();

    const seeE7 = computeSquareSee(chessAfter.fen(), 'e7', 'b');
    expect(seeE7).toBe(-200);

    const sac = detectGenuineSacrifice(fenBefore, chessAfter.fen(), {
      from: move!.from,
      to: move!.to,
      piece: move!.piece,
      captured: move!.captured,
    });
    expect(sac.isSacrifice).toBe(false);
  });

  it('detects 27. Qxd4!! as a genuine Queen sacrifice on d4 even though White equalizes after Rxe8+', () => {
    // After 25. bxc4 Bxd4 26. Rbd1 e5: White plays 27. Qxd4!! (captures Bishop on d4; e5 attacks d4, Rd1 defends d4)
    const fenBefore = '4r1k1/5ppp/8/4p3/3b4/2Q5/5PPP/3RR1K1 w - - 0 27';
    const chessAfter = new Chess(fenBefore);
    const move = chessAfter.move('Qxd4');
    expect(move).not.toBeNull();
    expect(move!.captured).toBe('b');

    const seeD4 = computeSquareSee(chessAfter.fen(), 'd4', 'b');
    expect(seeD4).toBe(800);

    const sac = detectGenuineSacrifice(fenBefore, chessAfter.fen(), {
      from: move!.from,
      to: move!.to,
      piece: move!.piece,
      captured: move!.captured,
    });
    expect(sac.isSacrifice).toBe(true);
    expect(sac.pieceType).toBe('q');
    expect(sac.pieceSquare).toBe('d4');
    expect(sac.netLossCp).toBe(500);
  });
});
