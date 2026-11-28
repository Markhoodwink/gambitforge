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
  fenBefore: string;
  fenAfter: string;
  verificationStatus: 'curated_mistake' | 'unverified' | 'engine_blunder';
  refutationNote?: string;
  evalDropCp?: number;
}

export interface TranspositionItem {
  gameId: string;
  moveNumber: number;
  playedSan: string;
  expectedSan: string;
  rejoinedAtMove: number;
  branchName: string;
}

export interface BookAlternativeItem {
  gameId: string;
  gameUrl: string;
  opponent: string;
  result: ExternalGame['result'];
  branchName: string;
  moveNumber: number;
  playedSan: string;
  expectedSan: string;
  note: string;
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
  transpositions: TranspositionItem[];
  bookAlternatives: BookAlternativeItem[];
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

function findBranchNameForNode(nodeId: string, fallback: string): string {
  return QG_NODES[nodeId]?.branchName ?? fallback;
}

export function analyzeGamesForLeaks(games: ExternalGame[]): GameLeakReport {
  const leaks: WhiteLeakItem[] = [];
  const transpositions: TranspositionItem[] = [];
  const bookAlternatives: BookAlternativeItem[] = [];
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
    let outcome:
      | 'repertoire_hit'
      | 'book_alternative'
      | 'white_leak'
      | 'black_deviated_first' = 'repertoire_hit';

    for (let ply = 3; ply < game.movesSan.length; ply += 1) {
      const san = game.movesSan[ply];
      const fenBefore = chess.fen();
      const nodeId = normalizeFen(fenBefore);
      const node = QG_NODES[nodeId];
      if (!node) {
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
          // Check 1: Transposition lookahead across next 1..4 plies
          let transposedTo: {
            ply: number;
            rejoinedMoveNumber: number;
            rejoinedNodeId: string;
            appliedMoves: string[];
            finalFen: string;
          } | null = null;

          const lookChess = new Chess(fenBefore);
          const applied: string[] = [];
          const maxLookPly = Math.min(game.movesSan.length - 1, ply + 3);

          for (let lookPly = ply; lookPly <= maxLookPly; lookPly += 1) {
            const lookSan = game.movesSan[lookPly];
            try {
              lookChess.move(lookSan);
              applied.push(lookSan);
            } catch {
              break;
            }
            if (lookPly > ply) {
              const candId = normalizeFen(lookChess.fen());
              if (candId !== nodeId && QG_NODES[candId]) {
                transposedTo = {
                  ply: lookPly,
                  rejoinedMoveNumber: lookChess.moveNumber(),
                  rejoinedNodeId: candId,
                  appliedMoves: [...applied],
                  finalFen: lookChess.fen(),
                };
                break;
              }
            }
          }

          if (transposedTo) {
            totalWhiteBookMatches += 1;
            const branchInfo = findMatchingBranchId(prefixPlayed);
            transpositions.push({
              gameId: game.id,
              moveNumber,
              playedSan: san,
              expectedSan: node.expectedMove.san,
              rejoinedAtMove: transposedTo.rejoinedMoveNumber,
              branchName: findBranchNameForNode(
                transposedTo.rejoinedNodeId,
                branchInfo.branchName
              ),
            });

            // Advance replay state directly to the rejoined graph node
            chess.load(transposedTo.finalFen);
            prefixPlayed.push(...transposedTo.appliedMoves);
            matchedBranch = findMatchingBranchId(prefixPlayed);
            ply = transposedTo.ply;
            continue;
          }

          // Check 2: Curated book alternative
          const bookAlt = node.bookAlternatives?.find((a) => a.san === san);
          if (bookAlt) {
            totalWhiteBookMatches += 1;
            outcome = 'book_alternative';
            const branchInfo = findMatchingBranchId(prefixPlayed);
            matchedBranch = branchInfo;
            bookAlternatives.push({
              gameId: game.id,
              gameUrl: game.url,
              opponent: game.opponent,
              result: game.result,
              branchName: branchInfo.branchName,
              moveNumber,
              playedSan: san,
              expectedSan: node.expectedMove.san,
              note: bookAlt.note,
            });
            break;
          }

          // Check 3: Curated mistake vs unverified deviation
          const afterChess = new Chess(fenBefore);
          try {
            afterChess.move(san);
          } catch {
            break;
          }

          const curatedMistake = node.commonMistakes?.find(
            (m) => m.moveSan === san
          );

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
            fenBefore,
            fenAfter: afterChess.fen(),
            verificationStatus: curatedMistake
              ? 'curated_mistake'
              : 'unverified',
            refutationNote: curatedMistake?.reason,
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
      else if (outcome === 'repertoire_hit' || outcome === 'book_alternative') {
        stat.hits += 1;
      }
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
    transpositions,
    bookAlternatives,
    blackDeviations,
    branchStats: Array.from(branchMap.values()).filter((b) => b.games > 0),
  };
}

export const analyzeRepertoireLeaks = analyzeGamesForLeaks;
