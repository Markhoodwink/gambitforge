import { describe, expect, it } from 'vitest';
import { analyzePlayerProfile } from './profileAnalytics';
import type { ExternalGame, ExternalPlayerProfile } from '../types/opening';

function makeGame(overrides: Partial<ExternalGame> & { id: string }): ExternalGame {
  return {
    platform: 'lichess',
    url: `https://lichess.org/${overrides.id}`,
    date: '2026-11-30T10:00:00.000Z',
    playedAt: Date.parse('2026-11-30T10:00:00.000Z'),
    opponent: 'Opponent',
    opponentRating: 1650,
    userRating: 1650,
    timeClass: 'blitz',
    result: 'win',
    termination: 'resignation',
    userColor: 'white',
    eco: 'D35',
    openingName: "Queen's Gambit Declined: Exchange Variation",
    moveCount: 32,
    movesSan: ['d4', 'd5', 'c4', 'e6'],
    ...overrides,
  };
}

describe('profileAnalytics pure engine', () => {
  it('handles empty games gracefully', () => {
    const report = analyzePlayerProfile([], null);
    expect(report.totalGames).toBe(0);
    expect(report.overall.winPct).toBe(0);
    expect(report.insights).toHaveLength(0);
    expect(report.priorityGames).toHaveLength(0);
  });

  it('computes W/D/L, color split, time-control delta, opening strengths/weaknesses, and tilt detection', () => {
    const baseMs = Date.parse('2026-11-29T10:00:00.000Z');
    const games: ExternalGame[] = [
      // 3 strong White QGD wins (fresh games)
      makeGame({ id: 'g1', playedAt: baseMs, userRating: 1600, result: 'win', userColor: 'white', eco: 'D35', openingName: "Queen's Gambit Declined: Exchange" }),
      makeGame({ id: 'g2', playedAt: baseMs + 3_600_000, userRating: 1612, result: 'win', userColor: 'white', eco: 'D35', openingName: "Queen's Gambit Declined: Main" }),
      makeGame({ id: 'g3', playedAt: baseMs + 7_200_000, userRating: 1624, result: 'win', userColor: 'white', eco: 'D35', openingName: "Queen's Gambit Declined: Tartakower" }),
      // 1st loss (fresh) -> triggers tilt window
      makeGame({ id: 'g4', playedAt: baseMs + 10_800_000, userRating: 1636, result: 'loss', termination: 'timeout', userColor: 'black', eco: 'B90', openingName: 'Sicilian Defense: Najdorf', moveCount: 18 }),
      // 3 rapid-fire post-loss games within 10 mins of previous loss -> tilt!
      makeGame({ id: 'g5', playedAt: baseMs + 11_100_000, userRating: 1624, result: 'loss', termination: 'checkmate', userColor: 'black', eco: 'B90', openingName: 'Sicilian Defense: Najdorf', moveCount: 16 }),
      makeGame({ id: 'g6', playedAt: baseMs + 11_400_000, userRating: 1612, result: 'loss', termination: 'timeout', userColor: 'black', eco: 'B90', openingName: 'Sicilian Defense: Najdorf', moveCount: 28 }),
      makeGame({ id: 'g7', playedAt: baseMs + 11_700_000, userRating: 1600, result: 'loss', termination: 'resignation', userColor: 'black', eco: 'B90', openingName: 'Sicilian Defense: Najdorf', moveCount: 45 }),
    ];

    const profile: ExternalPlayerProfile = {
      username: 'Mark',
      platform: 'lichess',
      ratings: { blitz: 1600, rapid: 1720 },
    };

    const report = analyzePlayerProfile(games, profile, new Set(['g4']));

    expect(report.totalGames).toBe(7);
    expect(report.overall.wins).toBe(3);
    expect(report.overall.losses).toBe(4);
    expect(report.white.scorePct).toBe(100);
    expect(report.black.scorePct).toBe(0);

    const blitzTc = report.timeControls.find((t) => t.timeClass === 'blitz');
    expect(blitzTc?.games).toBe(7);
    expect(blitzTc?.currentRating).toBe(1600);
    expect(blitzTc?.netRatingDelta).toBe(0);

    expect(report.whiteOpenings[0].status).toBe('strength');
    expect(report.whiteOpenings[0].gambitForgeFamily).toBe('Ферзевый гамбит');
    expect(report.blackOpenings[0].status).toBe('weakness');
    expect(report.blackOpenings[0].gambitForgeFamily).toBe('Сицилианская защита');

    expect(report.lossTerminations.timeout).toBe(2);
    expect(report.lossTerminations.timeoutPct).toBe(50);

    expect(report.lossLengthBuckets.find((b) => b.id === 'opening')?.losses).toBe(2);
    expect(report.lossLengthBuckets.find((b) => b.id === 'middlegame')?.losses).toBe(1);
    expect(report.lossLengthBuckets.find((b) => b.id === 'endgame')?.losses).toBe(1);

    expect(report.tilt.postLossGames).toBe(3);
    expect(report.tilt.tiltRisk).toBe('high');
    expect(report.insights.length).toBeGreaterThanOrEqual(2);
    expect(report.priorityGames[0].game.id).toBe('g4');
    expect(report.priorityGames[0].reasonTag).toBe('Пробоина в дебюте');
  });
});
