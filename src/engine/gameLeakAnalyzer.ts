import { Chess } from 'chess.js';
import { QG_BRANCHES, QG_NODES } from '../data/queensGambitRepertoire';
import { normalizeFen } from './openingGraph';
import type { ExternalGame } from '../types/opening';

export interface WhiteLeakItem {
  gameId: string;
  platform: ExternalGame['platform'];
  gameUrl: string;
  date: string;
  opponent: string;
  opponentRating: number | null;
  result: ExternalGame['result'];
  nodeId: string;
  branchId: string;
  branchName: string;
  moveNumber: number;
  plyCount: number;
  playedSan: string;
  expectedSan: string;
}

export interface BlackDeviationItem {
  gameId: string;
  opponent: string;
  moveNumber: number;
  playedSan: string;
  nearBranchName: string;
}

export interface BranchRealStats {
  branchId: string;
  branchName: string;
  eco: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  hits: number;
  leaks: number;
}

export interface GameLeakReport {
  totalGames: number;
  winRatePct: number;
  theoryAccuracyPct: number;
  leaks: WhiteLeakItem[];
  blackDeviations: BlackDeviationItem[];
  branchStats: BranchRealStats[];
}

function findMatchingBranchId(movesPlayedSoFar: string[]): {
  branchId: string;
  branchName: string;
} {
  let best = QG_BRANCHES[0];
  let bestMatchLen = -1;

  for (const branch of QG_BRANCHES) {
    let len = 0;
    for (
      let i = 0;
      i < Math.min(movesPlayedSoFar.length, branch.canonicalMoves.length);
      i += 1
    ) {
      if (movesPlayedSoFar[i] === branch.canonicalMoves[i]) {
        len += 1;
      } else {
        break;
      }
    }
    if (len > bestMatchLen) {
      bestMatchLen = len;
      best = branch;
    }
  }

  return { branchId: best.id, branchName: best.shortName };
}

export function analyzeGamesForLeaks(games: ExternalGame[]): GameLeakReport {
  const leaks: WhiteLeakItem[] = [];
  const blackDeviations: BlackDeviationItem[] = [];
  const branchMap = new Map<string, BranchRealStats>();

  for (const b of QG_BRANCHES) {
    branchMap.set(b.id, {
      branchId: b.id,
      branchName: b.shortName,
      eco: b.eco,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      hits: 0,
      leaks: 0,
    });
  }

  let winsTotal = 0;
  let totalWhiteBookOpportunities = 0;
  let totalWhiteBookMatches = 0;

  for (const game of games) {
    if (game.result === 'win') winsTotal += 1;
    const chess = new Chess();

    // Replay 1. d4 d5 2. c4 first
    if (
      game.movesSan.length < 4 ||
      game.movesSan[0] !== 'd4' ||
      game.movesSan[1] !== 'd5' ||
      game.movesSan[2] !== 'c4'
    ) {
      continue;
    }

    try {
      chess.move('d4');
      chess.move('d5');
      chess.move('c4');
    } catch {
      continue;
    }

    const prefixPlayed = ['d4', 'd5', 'c4'];
    let matchedBranch = findMatchingBranchId(prefixPlayed);
    let outcome: 'repertoire_hit' | 'white_leak' | 'black_deviated_first' =
      'repertoire_hit';

    for (let ply = 3; ply < game.movesSan.length; ply += 1) {
      const san = game.movesSan[ply];
      const fenBefore = chess.fen();
      const nodeId = normalizeFen(fenBefore);
      const node = QG_NODES[nodeId];
      if (!node) {
        // Reached terminal node cleanly
        break;
      }

      const moveNumber = chess.moveNumber();
      if (moveNumber > 10) break;

      if (chess.turn() === 'w') {
        if (!node.expectedMove) break;
        totalWhiteBookOpportunities += 1;

        if (san === node.expectedMove.san) {
          totalWhiteBookMatches += 1;
        } else {
          outcome = 'white_leak';
          const branchInfo = findMatchingBranchId(prefixPlayed);
          matchedBranch = branchInfo;
          leaks.push({
            gameId: game.id,
            platform: game.platform,
            gameUrl: game.url,
            date: game.date,
            opponent: game.opponent,
            opponentRating: game.opponentRating,
            result: game.result,
            nodeId,
            branchId: branchInfo.branchId,
            branchName: branchInfo.branchName,
            moveNumber,
            plyCount: ply,
            playedSan: san,
            expectedSan: node.expectedMove.san,
          });
          break;
        }
      } else {
        const isBookReply = node.opponentReplies?.some((r) => r.san === san);
        if (!isBookReply) {
          outcome = 'black_deviated_first';
          const branchInfo = findMatchingBranchId(prefixPlayed);
          matchedBranch = branchInfo;
          blackDeviations.push({
            gameId: game.id,
            opponent: game.opponent,
            moveNumber,
            playedSan: san,
            nearBranchName: branchInfo.branchName,
          });
          break;
        }
      }

      try {
        chess.move(san);
        prefixPlayed.push(san);
        matchedBranch = findMatchingBranchId(prefixPlayed);
      } catch {
        break;
      }
    }

    const stat = branchMap.get(matchedBranch.branchId);
    if (stat) {
      stat.games += 1;
      if (game.result === 'win') stat.wins += 1;
      else if (game.result === 'draw') stat.draws += 1;
      else stat.losses += 1;

      if (outcome === 'white_leak') stat.leaks += 1;
      else if (outcome === 'repertoire_hit') stat.hits += 1;
    }
  }

  const totalGames = games.length;
  const winRatePct =
    totalGames > 0 ? Math.round((winsTotal / totalGames) * 100) : 0;
  const theoryAccuracyPct =
    totalWhiteBookOpportunities > 0
      ? Math.round(
          (totalWhiteBookMatches / totalWhiteBookOpportunities) * 100
        )
      : 100;

  return {
    totalGames,
    winRatePct,
    theoryAccuracyPct,
    leaks,
    blackDeviations,
    branchStats: Array.from(branchMap.values()).filter((b) => b.games > 0),
  };
}
