import { describe, expect, it } from 'vitest';
import { analyzeGamesForLeaks } from './gameLeakAnalyzer';
import type { ExternalGame } from '../types/opening';

describe('gameLeakAnalyzer real-game leak detection', () => {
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

    expect(report.blackDeviations).toHaveLength(1);
    expect(report.blackDeviations[0]?.moveNumber).toBe(3);
    expect(report.blackDeviations[0]?.playedSan).toBe('a6');

    expect(report.branchStats.length).toBeGreaterThanOrEqual(2);
  });
});
