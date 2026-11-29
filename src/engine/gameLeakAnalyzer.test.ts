import { describe, expect, it } from 'vitest';
import { analyzeGamesForLeaks } from './gameLeakAnalyzer';
import type { ExternalGame } from '../types/opening';

describe('gameLeakAnalyzer transposition & book-alternative detection', () => {
  it('detects repertoire hits, move-6 White leaks, and Black early deviations with W/D/L stats', () => {
    const games: ExternalGame[] = [
      // 1. Repertoire hit (full QGD Exchange 10 moves)
      {
        id: 'g1',
        platform: 'lichess',
        url: 'https://lichess.org/g1',
        date: '2026-11-28T10:00:00Z',
        opponent: 'Opp1',
        opponentRating: 1750,
        timeClass: 'rapid',
        result: 'win',
        movesSan: [
          'd4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'Be7',
          'e3', 'c6', 'Bd3', 'Nbd7', 'Qc2', 'O-O', 'Nge2', 'Re8', 'O-O',
        ],
      },
      // 2. White leak on move 6 in QGA Classical: 6. dxc5 instead of 6. O-O
      {
        id: 'g2',
        platform: 'chesscom',
        url: 'https://chess.com/game/g2',
        date: '2026-11-28T11:00:00Z',
        opponent: 'Opp2',
        opponentRating: 1680,
        timeClass: 'blitz',
        result: 'loss',
        movesSan: [
          'd4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5', 'dxc5',
        ],
      },
      // 3. Black deviates on move 3 (e.g., 3... a6)
      {
        id: 'g3',
        platform: 'lichess',
        url: 'https://lichess.org/g3',
        date: '2026-11-28T12:00:00Z',
        opponent: 'Opp3',
        opponentRating: 1810,
        timeClass: 'rapid',
        result: 'draw',
        movesSan: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'a6', 'cxd5'],
      },
    ];

    const report = analyzeGamesForLeaks(games);

    expect(report.totalGames).toBe(3);
    expect(report.winRatePct).toBe(33);
    expect(report.leaks).toHaveLength(1);
    expect(report.leaks[0]?.moveNumber).toBe(6);
    expect(report.leaks[0]?.playedSan).toBe('dxc5');
    expect(report.leaks[0]?.expectedSan).toBe('O-O');
    expect(report.leaks[0]?.branchId).toBe('qga-classical');
    expect(report.leaks[0]?.verificationStatus).toBe('curated_mistake');

    expect(report.blackDeviations).toHaveLength(1);
    expect(report.blackDeviations[0]?.moveNumber).toBe(3);
    expect(report.blackDeviations[0]?.playedSan).toBe('a6');
    expect(report.branchStats.length).toBeGreaterThanOrEqual(2);
  });

  it('regression: recognizes Slav 3. Nc3 Nf6 4. Nf3 transposition, covers 4... Bf5 sideline, and flags genuine non-book Black deviation cleanly', () => {
    const games: ExternalGame[] = [
      {
        id: 'slav-bf5-game',
        platform: 'chesscom',
        url: 'https://chess.com/game/slav-bf5-game',
        date: '2026-11-28T13:00:00Z',
        opponent: 'RealOpp',
        opponentRating: 1790,
        timeClass: 'rapid',
        result: 'win',
        movesSan: [
          'd4', 'd5', 'c4', 'c6', 'Nc3', 'Nf6', 'Nf3', 'Bf5',
          'Bg5', 'Ne4',
        ],
      },
      {
        id: 'slav-nbd7-game',
        platform: 'chesscom',
        url: 'https://chess.com/game/slav-nbd7-game',
        date: '2026-11-28T13:30:00Z',
        opponent: 'OtherOpp',
        opponentRating: 1750,
        timeClass: 'rapid',
        result: 'win',
        movesSan: ['d4', 'd5', 'c4', 'c6', 'Nc3', 'Nf6', 'Nf3', 'Nbd7', 'Bg5'],
      },
    ];

    const report = analyzeGamesForLeaks(games);
    // In game 1: 4... Bf5 is now a known sideline, so 5. Bg5 (instead of 5. cxd5) is flagged
    // In game 2: 4... Nbd7 is outside the repertoire, flagged cleanly as Black deviation with zero White leak
    expect(report.leaks).toHaveLength(1);
    expect(report.leaks[0]?.gameId).toBe('slav-bf5-game');
    expect(report.leaks[0]?.moveNumber).toBe(5);
    expect(report.leaks[0]?.playedSan).toBe('Bg5');
    expect(report.leaks[0]?.expectedSan).toBe('cxd5');

    expect(report.transpositions).toHaveLength(2);
    expect(report.transpositions[0]?.moveNumber).toBe(3);
    expect(report.transpositions[0]?.playedSan).toBe('Nc3');
    expect(report.transpositions[0]?.expectedSan).toBe('Nf3');
    expect(report.transpositions[0]?.rejoinedAtMove).toBe(4);

    expect(report.blackDeviations).toHaveLength(1);
    expect(report.blackDeviations[0]?.moveNumber).toBe(4);
    expect(report.blackDeviations[0]?.playedSan).toBe('Nbd7');
  });

  it('does not flag QGD 3. Nf3 Nf6 4. Nc3 Be7 as a leak', () => {
    const games: ExternalGame[] = [
      {
        id: 'qgd-alt',
        platform: 'lichess',
        url: 'https://lichess.org/qgd-alt',
        date: '2026-11-28T14:00:00Z',
        opponent: 'OppQgd',
        opponentRating: 1850,
        timeClass: 'rapid',
        result: 'win',
        movesSan: ['d4', 'd5', 'c4', 'e6', 'Nf3', 'Nf6', 'Nc3', 'Be7', 'cxd5', 'exd5', 'Bg5'],
      },
    ];

    const report = analyzeGamesForLeaks(games);
    expect(report.leaks).toHaveLength(0);
    expect(report.bookAlternatives).toHaveLength(1);
    expect(report.bookAlternatives[0]?.playedSan).toBe('Nf3');
  });

  it('classifies curated book alternative without transposition (3. e3 in QGA) as book_alternative', () => {
    const games: ExternalGame[] = [
      {
        id: 'qga-e3',
        platform: 'lichess',
        url: 'https://lichess.org/qga-e3',
        date: '2026-11-28T15:00:00Z',
        opponent: 'OppQga',
        opponentRating: 1700,
        timeClass: 'blitz',
        result: 'draw',
        movesSan: ['d4', 'd5', 'c4', 'dxc4', 'e3', 'e5'],
      },
    ];

    const report = analyzeGamesForLeaks(games);
    expect(report.leaks).toHaveLength(0);
    expect(report.bookAlternatives).toHaveLength(1);
    expect(report.bookAlternatives[0]?.playedSan).toBe('e3');
    expect(report.theoryAccuracyPct).toBe(100);
  });

  it('flags genuine mistake 5. Nxd5 Qxd5 in QGD Exchange as white_leak', () => {
    const games: ExternalGame[] = [
      {
        id: 'qgd-blunder',
        platform: 'lichess',
        url: 'https://lichess.org/qgd-blunder',
        date: '2026-11-28T16:00:00Z',
        opponent: 'OppBlunder',
        opponentRating: 1620,
        timeClass: 'blitz',
        result: 'loss',
        movesSan: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Nxd5', 'Qxd5'],
      },
    ];

    const report = analyzeGamesForLeaks(games);
    expect(report.leaks).toHaveLength(1);
    expect(report.leaks[0]?.moveNumber).toBe(5);
    expect(report.leaks[0]?.playedSan).toBe('Nxd5');
    expect(report.leaks[0]?.expectedSan).toBe('Bg5');
    expect(report.leaks[0]?.verificationStatus).toBe('curated_mistake');
  });

  it('classifies 1. d4 d5 2. c4 Nf6 3. Nc3 (Marshall) as book_alternative, not a leak', () => {
    const games: ExternalGame[] = [
      {
        id: 'marshall-nc3',
        platform: 'chesscom',
        url: 'https://chess.com/game/marshall-nc3',
        date: '2026-11-28T17:00:00Z',
        opponent: 'OppMarshall',
        opponentRating: 1740,
        timeClass: 'rapid',
        result: 'win',
        movesSan: ['d4', 'd5', 'c4', 'Nf6', 'Nc3', 'g6'],
      },
    ];

    const report = analyzeGamesForLeaks(games);
    expect(report.leaks).toHaveLength(0);
    expect(report.bookAlternatives).toHaveLength(1);
    expect(report.bookAlternatives[0]?.playedSan).toBe('Nc3');
    expect(report.theoryAccuracyPct).toBe(100);
  });

  it('flags Black 3... Ne4 in Alapin (sicilian-anti) and matches Najdorf cleanly', () => {
    const games: ExternalGame[] = [
      {
        id: 'alapin-ne4-leak',
        platform: 'lichess',
        url: 'https://lichess.org/alapin-ne4',
        date: '2026-11-29T18:00:00Z',
        opponent: 'WhiteClub',
        opponentRating: 1680,
        timeClass: 'blitz',
        result: 'loss',
        userColor: 'black',
        movesSan: ['e4', 'c5', 'c3', 'Nf6', 'e5', 'Ne4', 'd3'],
      },
      {
        id: 'najdorf-clean',
        platform: 'lichess',
        url: 'https://lichess.org/najdorf-clean',
        date: '2026-11-29T18:10:00Z',
        opponent: 'WhiteNajdorf',
        opponentRating: 1820,
        timeClass: 'rapid',
        result: 'win',
        userColor: 'black',
        movesSan: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e5'],
      },
    ];

    const report = analyzeGamesForLeaks(games);
    expect(report.totalGames).toBe(2);
    expect(report.leaks).toHaveLength(1);
    expect(report.leaks[0]).toMatchObject({
      gameId: 'alapin-ne4-leak',
      openingId: 'sicilian-anti',
      userColor: 'black',
      moveNumber: 3,
      playedSan: 'Ne4',
      expectedSan: 'Nd5',
      verificationStatus: 'curated_mistake',
    });
  });
});
