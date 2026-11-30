import { describe, expect, it } from 'vitest';
import {
  classifyMove,
  computeMoveAccuracy,
  cpToWinPercent,
  extractLichessGameId,
  generateCoachComment,
  parseReviewPgn,
} from './gameReviewEngine';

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
});
