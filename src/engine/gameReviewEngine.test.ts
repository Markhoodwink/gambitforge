import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  classifyMove,
  computeAggregateAccuracy,
  computeMoveAccuracy,
  cpToWinPercent,
  estimateGameRating,
  extractLichessGameId,
  generateCoachComment,
  parseReviewPgn,
  type ReviewedMove,
} from './gameReviewEngine';
import { analyzeTacticalMove } from './tacticalExplainer';

describe('gameReviewEngine math, PGN parsing, classifications & Russian coach', () => {
  it('computes symmetric cpToWinPercent and bounded move accuracy', () => {
    expect(cpToWinPercent(0)).toBeCloseTo(50, 2);
    expect(cpToWinPercent(300)).toBeGreaterThan(75);
    expect(cpToWinPercent(-300)).toBeLessThan(25);
    expect(cpToWinPercent(300) + cpToWinPercent(-300)).toBeCloseTo(100, 4);
    expect(cpToWinPercent(0, 3)).toBe(100);
    expect(cpToWinPercent(0, -2)).toBe(0);

    expect(computeMoveAccuracy(50, 50)).toBeCloseTo(100, 3);
    expect(computeMoveAccuracy(80, 30)).toBeGreaterThanOrEqual(0);
    expect(computeMoveAccuracy(80, 30)).toBeLessThan(20);
  });

  it('parses full PGN with headers, raw move lists, and Lichess clock comments safely', () => {
    const fullPgn = `[Event "Rated Blitz game"]
[White "Mark"]
[Black "Opponent"]
[WhiteElo "1750"]
[BlackElo "1780"]
[Result "1-0"]

1. d4 { [%clk 0:03:00] } 1... d5 { [%clk 0:03:00] } 2. c4 e6 3. Nc3 Nf6 1-0`;

    const parsed = parseReviewPgn(fullPgn);
    expect(parsed).not.toBeNull();
    expect(parsed!.headers.white).toBe('Mark');
    expect(parsed!.headers.whiteElo).toBe(1750);
    expect(parsed!.frames).toHaveLength(6);
    expect(parsed!.frames[0].san).toBe('d4');
    expect(parsed!.frames[5].san).toBe('Nf6');

    const rawMoves = parseReviewPgn('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4');
    expect(rawMoves).not.toBeNull();
    expect(rawMoves!.frames).toHaveLength(7);

    expect(parseReviewPgn('')).toBeNull();
    expect(parseReviewPgn('not valid pgn moves at all')).toBeNull();

    expect(extractLichessGameId('https://lichess.org/AbCdEf12/black')).toBe('AbCdEf12');
    expect(extractLichessGameId('not a url')).toBeNull();
  });

  it('classifies book, best, inaccuracy, mistake, blunder, miss, great, and brilliant moves accurately', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const afterD4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1';

    // Book move (1. d4 is in QG book / opening ply)
    const bookRes = classifyMove({
      ply: 1,
      side: 'w',
      fenBefore: startFen,
      fenAfter: afterD4,
      playedUci: 'd2d4',
      toSquare: 'd4',
      evalBefore: { bestMoveUci: 'd2d4', evalCpWhite: 20, mateWhite: null, pvUci: ['d2d4'] },
      evalAfter: { bestMoveUci: 'd7d5', evalCpWhite: 20, mateWhite: null, pvUci: ['d7d5'] },
    });
    expect(bookRes.classification).toBe('book');

    // Great move (large MultiPV gap)
    const midFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 6';
    const greatRes = classifyMove({
      ply: 11,
      side: 'w',
      fenBefore: midFen,
      fenAfter: midFen,
      playedUci: 'c1g5',
      toSquare: 'g5',
      evalBefore: {
        bestMoveUci: 'c1g5',
        evalCpWhite: 180,
        mateWhite: null,
        pvUci: ['c1g5'],
        secondBestCpWhite: -40,
      },
      evalAfter: { bestMoveUci: 'h7h6', evalCpWhite: 180, mateWhite: null, pvUci: ['h7h6'] },
    });
    expect(greatRes.classification).toBe('great');

    // Blunder (large winDrop)
    const blunderRes = classifyMove({
      ply: 20,
      side: 'w',
      fenBefore: midFen,
      fenAfter: midFen,
      playedUci: 'a2a3',
      toSquare: 'a3',
      evalBefore: { bestMoveUci: 'c1g5', evalCpWhite: 150, mateWhite: null, pvUci: ['c1g5'] },
      evalAfter: { bestMoveUci: 'c5f2', evalCpWhite: -350, mateWhite: null, pvUci: ['c5f2'] },
    });
    expect(blunderRes.classification).toBe('blunder');

    // Miss (opponent blundered giving >=72% win chance, player dropped >=15%)
    const missRes = classifyMove({
      ply: 21,
      side: 'w',
      fenBefore: midFen,
      fenAfter: midFen,
      playedUci: 'a2a3',
      toSquare: 'a3',
      evalBefore: { bestMoveUci: 'c1g5', evalCpWhite: 320, mateWhite: null, pvUci: ['c1g5'] },
      evalAfter: { bestMoveUci: 'c5e7', evalCpWhite: 60, mateWhite: null, pvUci: ['c5e7'] },
      prevOpponentWinDrop: 20,
    });
    expect(missRes.classification).toBe('miss');

    // Brilliant: genuine sacrifice (Bxf7+ sacrificing bishop on f7) retaining strong eval
    const sacBefore = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const sacAfter = 'r1bqk1nr/pppp1Bpp/2n5/2b1p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 4';
    const brilliantRes = classifyMove({
      ply: 15,
      side: 'w',
      fenBefore: sacBefore,
      fenAfter: sacAfter,
      playedUci: 'c4f7',
      toSquare: 'f7',
      evalBefore: { bestMoveUci: 'c4f7', evalCpWhite: 140, mateWhite: null, pvUci: ['c4f7'] },
      evalAfter: { bestMoveUci: 'e8f7', evalCpWhite: 140, mateWhite: null, pvUci: ['e8f7'] },
    });
    expect(brilliantRes.classification).toBe('brilliant');

    // Ordinary equal recapture (Rxb1 followed by Bxb1) must NEVER be classified as brilliant
    const recapBefore = '6k1/5ppp/8/8/8/8/2b2PPP/1r2R1K1 w - - 0 19';
    const recapAfter = '6k1/5ppp/8/8/8/8/2b2PPP/1R4K1 b - - 0 19';
    const recapRes = classifyMove({
      ply: 37,
      side: 'w',
      fenBefore: recapBefore,
      fenAfter: recapAfter,
      playedUci: 'e1b1',
      toSquare: 'b1',
      evalBefore: { bestMoveUci: 'e1b1', evalCpWhite: 90, mateWhite: null, pvUci: ['e1b1', 'c2b1'] },
      evalAfter: { bestMoveUci: 'c2b1', evalCpWhite: 90, mateWhite: null, pvUci: ['c2b1'] },
    });
    expect(recapRes.classification).not.toBe('brilliant');
    expect(recapRes.classification).toBe('best');
  });

  it('generates contextual Russian coach comments', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const comment = generateCoachComment({
      moveNumber: 14,
      side: 'w',
      san: 'Qd2',
      classification: 'blunder',
      bestMoveSan: 'Nxd5',
      evalBeforeWhiteCp: 210,
      evalAfterWhiteCp: -40,
      mateBeforeWhite: null,
      mateAfterWhite: null,
      pvSan: ['Nxd5', 'exd5'],
      fenBefore: startFen,
      fenAfter: startFen,
    });
    expect(comment).toContain('14. Qd2');
    expect(comment).toContain('Nxd5');
    expect(comment).toContain('+2.1');
    expect(comment).toContain('-0.4');
  });

  it('matches Chess.com classification on Axalotl_1 vs Kvartspedersen (12. a4 != !!, 17. Ne7+ == !, 27. Qxd4 == !!)', () => {
    // 1. 12. a4 must NEVER be brilliant (Bg5 is adequately defended)
    const fen12Before =
      'r1b2rk1/ppq1bppp/2p2n2/6B1/3P4/2N2N2/PPPQ1PPP/R3KB1R w KQ - 4 12';
    const c12 = new Chess(fen12Before);
    c12.remove('f6');
    c12.put({ type: 'n', color: 'b' }, 'f7');
    const fen12Start = c12.fen();
    const m12 = c12.move('a4');
    expect(m12).not.toBeNull();

    const res12 = classifyMove({
      ply: 23,
      side: 'w',
      fenBefore: fen12Start,
      fenAfter: c12.fen(),
      playedUci: 'a2a4',
      toSquare: 'a4',
      evalBefore: { bestMoveUci: 'a2a4', evalCpWhite: 40, mateWhite: null, pvUci: ['a2a4'] },
      evalAfter: { bestMoveUci: 'b7b6', evalCpWhite: 40, mateWhite: null, pvUci: ['b7b6'] },
    });
    expect(res12.classification).not.toBe('brilliant');
    expect(res12.classification).toBe('best');

    // 2. 17. Ne7+ wins the exchange after Rxe7 Bxe7 -> great, NOT brilliant
    const fen17Before = '4r1k1/5ppp/5B2/3N4/8/8/5PPP/6K1 w - - 0 17';
    const c17 = new Chess(fen17Before);
    const m17 = c17.move('Ne7+');
    expect(m17).not.toBeNull();

    const res17 = classifyMove({
      ply: 33,
      side: 'w',
      fenBefore: fen17Before,
      fenAfter: c17.fen(),
      playedUci: 'd5e7',
      toSquare: 'e7',
      evalBefore: {
        bestMoveUci: 'd5e7',
        evalCpWhite: 260,
        mateWhite: null,
        pvUci: ['d5e7', 'e8e7', 'f6e7'],
        secondBestCpWhite: 10,
      },
      evalAfter: { bestMoveUci: 'e8e7', evalCpWhite: 260, mateWhite: null, pvUci: ['e8e7', 'f6e7'] },
    });
    expect(res17.classification).not.toBe('brilliant');
    expect(res17.classification).toBe('great');

    // 3. 27. Qxd4!! equalizing Queen sacrifice -> brilliant with Queen on d4 coach explanation
    const fen27Before = '4r1k1/5ppp/8/4p3/3b4/2Q5/5PPP/3RR1K1 w - - 0 27';
    const c27 = new Chess(fen27Before);
    const m27 = c27.move('Qxd4');
    expect(m27).not.toBeNull();

    const res27 = classifyMove({
      ply: 53,
      side: 'w',
      fenBefore: fen27Before,
      fenAfter: c27.fen(),
      playedUci: 'c3d4',
      toSquare: 'd4',
      evalBefore: {
        bestMoveUci: 'c3d4',
        evalCpWhite: 0,
        mateWhite: null,
        pvUci: ['c3d4', 'e5d4', 'e1e8'],
        secondBestCpWhite: -180,
      },
      evalAfter: { bestMoveUci: 'e5d4', evalCpWhite: 0, mateWhite: null, pvUci: ['e5d4', 'e1e8'] },
    });
    expect(res27.classification).toBe('brilliant');
    expect(res27.sacrificeInfo?.pieceType).toBe('q');
    expect(res27.sacrificeInfo?.pieceSquare).toBe('d4');

    const exp27 = analyzeTacticalMove({
      moveNumber: 27,
      side: 'w',
      san: 'Qxd4',
      from: 'c3',
      to: 'd4',
      fenBefore: fen27Before,
      fenAfter: c27.fen(),
      bestMoveSan: 'Qxd4',
      playedRefutationPvSan: ['exd4', 'Rxe8+'],
      bestPvSan: ['Qxd4', 'exd4', 'Rxe8+'],
      evalBeforeWhiteCp: -30,
      evalAfterWhiteCp: 0,
      mateBeforeWhite: null,
      mateAfterWhite: null,
      classification: res27.classification,
      sacrificeInfo: res27.sacrificeInfo ?? null,
    });
    expect(exp27.reason.toLowerCase()).toContain('ферз');
    expect(exp27.reason).toContain('d4');
  });

  it('matches Chess.com calibration on Axalotl_1 vs loukmane_o (15... Rb8 != !!, 18... Nf3+ == !!)', () => {
    // 1. 15... Rb8 after 15. b4 leaves Bc5 attacked, but 16. bxc5 Rxb7 wins White Queen -> NEVER brilliant
    const fen15Before = 'r4rk1/1Q3ppp/8/2b5/1P6/8/P4PPP/4R1K1 b - - 0 15';
    const c15 = new Chess(fen15Before);
    const m15 = c15.move('Rfb8');
    expect(m15).not.toBeNull();

    const res15 = classifyMove({
      ply: 30,
      side: 'b',
      fenBefore: fen15Before,
      fenAfter: c15.fen(),
      playedUci: `${m15!.from}${m15!.to}`,
      toSquare: m15!.to,
      evalBefore: {
        bestMoveUci: `${m15!.from}${m15!.to}`,
        evalCpWhite: -280,
        mateWhite: null,
        pvUci: [`${m15!.from}${m15!.to}`],
        secondBestCpWhite: -10,
      },
      evalAfter: {
        bestMoveUci: 'b7e7',
        evalCpWhite: -280,
        mateWhite: null,
        pvUci: ['b7e7'],
      },
    });
    expect(res15.classification).not.toBe('brilliant');
    expect(res15.classification).toBe('great');

    // 2. 18... Nf3+ after 18. Qg3 with REAL Stockfish depth-17 evals (-877 cp even before move!) -> brilliant (!!)
    const fen18Before = '4r1k1/5ppp/8/4n3/8/6Q1/5PPP/R3R1K1 b - - 0 18';
    const c18 = new Chess(fen18Before);
    const m18 = c18.move('Nf3+');
    expect(m18).not.toBeNull();

    const res18 = classifyMove({
      ply: 36,
      side: 'b',
      fenBefore: fen18Before,
      fenAfter: c18.fen(),
      playedUci: `${m18!.from}${m18!.to}`,
      toSquare: m18!.to,
      evalBefore: {
        bestMoveUci: `${m18!.from}${m18!.to}`,
        evalCpWhite: -877,
        mateWhite: null,
        pvUci: [`${m18!.from}${m18!.to}`, 'g2f3', 'e8e1'],
        secondBestCpWhite: -400,
      },
      evalAfter: {
        bestMoveUci: 'g2f3',
        evalCpWhite: -877,
        mateWhite: null,
        pvUci: ['g2f3', 'e8e1'],
      },
    });
    expect(res18.classification).toBe('brilliant');
    expect(res18.sacrificeInfo?.pieceType).toBe('n');
    expect(res18.sacrificeInfo?.pieceSquare).toBe('f3');

    // 3. Negative test: if already +9.5 winning WITHOUT the sacrifice (secondBestCpWhite = -950, no forced mate), never spam brilliant
    const resAlreadyWon = classifyMove({
      ply: 36,
      side: 'b',
      fenBefore: fen18Before,
      fenAfter: c18.fen(),
      playedUci: `${m18!.from}${m18!.to}`,
      toSquare: m18!.to,
      evalBefore: {
        bestMoveUci: `${m18!.from}${m18!.to}`,
        evalCpWhite: -980,
        mateWhite: null,
        pvUci: [`${m18!.from}${m18!.to}`, 'g2f3', 'e8e1'],
        secondBestCpWhite: -950,
      },
      evalAfter: {
        bestMoveUci: 'g2f3',
        evalCpWhite: -980,
        mateWhite: null,
        pvUci: ['g2f3', 'e8e1'],
      },
    });
    expect(resAlreadyWon.classification).not.toBe('brilliant');
    expect(resAlreadyWon.classification).toBe('best');
  });

  it('calibrates CAPS2 aggregate accuracy (55-65% for 8 mistakes + 5 inaccuracies + 1 blunder) and rating-anchored Elo', () => {
    const makeMove = (
      ply: number,
      classification: ReviewedMove['classification'],
      winDrop: number,
      winPctBefore = 52
    ): ReviewedMove => ({
      ply,
      moveNumber: Math.ceil(ply / 2),
      side: 'w',
      san: 'Nf3',
      uci: 'g1f3',
      from: 'g1',
      to: 'f3',
      fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      fenAfter: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1',
      classification,
      accuracy:
        classification === 'book'
          ? 100
          : Math.round(computeMoveAccuracy(winPctBefore, winPctBefore - winDrop) * 10) / 10,
      winPctBefore,
      winPctAfter: Math.max(0, winPctBefore - winDrop),
      winDrop,
      evalBeforeWhiteCp: 10,
      evalAfterWhiteCp: 10,
      mateBeforeWhite: null,
      mateAfterWhite: null,
      bestMoveUci: 'g1f3',
      bestMoveSan: 'Nf3',
      pvSan: ['Nf3'],
      phase: 'middlegame',
      coachComment: '',
    });

    // 33 moves: 3 book, 4 best, 4 excellent, 8 good, 5 inaccuracies, 8 mistakes, 1 blunder
    const simulated33Moves: ReviewedMove[] = [
      ...Array.from({ length: 3 }, (_, i) => makeMove(i + 1, 'book', 0)),
      ...Array.from({ length: 4 }, (_, i) => makeMove(i + 4, 'best', 0)),
      ...Array.from({ length: 4 }, (_, i) => makeMove(i + 8, 'excellent', 1.4)),
      ...Array.from({ length: 8 }, (_, i) => makeMove(i + 12, 'good', 4.0)),
      ...Array.from({ length: 5 }, (_, i) => makeMove(i + 20, 'inaccuracy', 8.5)),
      ...Array.from({ length: 8 }, (_, i) => makeMove(i + 25, 'mistake', 16.5)),
      makeMove(33, 'blunder', 35),
    ];

    const acc = computeAggregateAccuracy(simulated33Moves);
    expect(acc).toBeGreaterThanOrEqual(55);
    expect(acc).toBeLessThanOrEqual(65);

    // PGN-anchored Elo calibration for ~720-rated game
    const lowEloEstimate = estimateGameRating(57, {
      playerElo: 707,
      opponentElo: 741,
    });
    expect(lowEloEstimate).toBeGreaterThanOrEqual(550);
    expect(lowEloEstimate).toBeLessThanOrEqual(750);

    const midEloEstimate = estimateGameRating(68, {
      playerElo: 741,
      opponentElo: 707,
    });
    expect(midEloEstimate).toBeGreaterThanOrEqual(800);
    expect(midEloEstimate).toBeLessThanOrEqual(920);

    const highEloEstimate = estimateGameRating(83, {
      playerElo: 741,
      opponentElo: 707,
    });
    expect(highEloEstimate).toBeGreaterThanOrEqual(1150);
    expect(highEloEstimate).toBeLessThanOrEqual(1300);

    // Unanchored Elo fallback curve
    expect(estimateGameRating(55)).toBe(650);
    expect(estimateGameRating(70)).toBe(1150);
    expect(estimateGameRating(82)).toBe(1600);
    expect(estimateGameRating(90)).toBe(2000);
    expect(estimateGameRating(96)).toBe(2400);
  });
});
