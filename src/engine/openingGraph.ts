import { Chess } from 'chess.js';
import type * as cg from 'chessground/types';
import { safeCreateChess } from './chessUtils';
import type {
  ColdStartContext,
  OpeningBranch,
  OpeningGraph,
  OpeningNode,
  PlayerColor,
} from '../types/opening';

/**
 * Strips halfmove clock and fullmove number so transpositions produce identical IDs.
 */
export function normalizeFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

export function toUci(move: { from: string; to: string; promotion?: string }): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function isPlayerTurnAtPly(
  ply: number,
  playerColor: PlayerColor
): boolean {
  return playerColor === 'white' ? ply % 2 === 0 : ply % 2 === 1;
}

export function getTurnColorFromFen(fen: string): cg.Color {
  const chess = safeCreateChess(fen);
  return chess.turn() === 'w' ? 'white' : 'black';
}

export function getLegalDests(fen: string): cg.Dests {
  const chess = safeCreateChess(fen);
  const dests: cg.Dests = new Map();
  const moves = chess.moves({ verbose: true });

  for (const move of moves) {
    const from = move.from as cg.Key;
    const to = move.to as cg.Key;
    const existing = dests.get(from);
    if (existing) {
      if (!existing.includes(to)) existing.push(to);
    } else {
      dests.set(from, [to]);
    }
  }
  return dests;
}

export type MoveEvaluation =
  | { kind: 'illegal' }
  | {
      kind: 'expected';
      san: string;
      uci: string;
      nextFen: string;
      lastMove: [cg.Key, cg.Key];
      nextNodeId?: string;
    }
  | {
      kind: 'mistake';
      san: string;
      uci: string;
      afterMistakeFen: string;
      mistakeLastMove: [cg.Key, cg.Key];
      refutationSan: string;
      refutationOrig: cg.Key;
      refutationDest: cg.Key;
      afterRefutationFen: string;
      reason: string;
    }
  | {
      kind: 'book_alternative';
      san: string;
      uci: string;
      afterMoveFen: string;
      note: string;
    }
  | {
      kind: 'other';
      san: string;
      uci: string;
      afterMoveFen: string;
    };

export function evaluatePlayerMove(
  node: OpeningNode,
  currentFen: string,
  orig: cg.Key,
  dest: cg.Key
): MoveEvaluation {
  const chess = new Chess(currentFen);
  let played;
  try {
    played = chess.move({ from: orig, to: dest, promotion: 'q' });
  } catch {
    return { kind: 'illegal' };
  }

  if (!played) return { kind: 'illegal' };

  const uci = toUci(played);
  const afterMoveFen = chess.fen();

  if (
    node.expectedMove &&
    (played.san === node.expectedMove.san || uci === node.expectedMove.uci)
  ) {
    return {
      kind: 'expected',
      san: played.san,
      uci,
      nextFen: afterMoveFen,
      lastMove: [orig, dest],
      nextNodeId: node.nextNodeId,
    };
  }

  const matchedMistake = node.commonMistakes?.find(
    (m) => m.moveSan === played.san
  );

  if (matchedMistake) {
    const refutationMove = chess.move(matchedMistake.refutationSan);
    if (refutationMove) {
      return {
        kind: 'mistake',
        san: played.san,
        uci,
        afterMistakeFen: afterMoveFen,
        mistakeLastMove: [orig, dest],
        refutationSan: refutationMove.san,
        refutationOrig: refutationMove.from as cg.Key,
        refutationDest: refutationMove.to as cg.Key,
        afterRefutationFen: chess.fen(),
        reason: matchedMistake.reason,
      };
    }
  }

  const matchedAlt = node.bookAlternatives?.find((a) => a.san === played.san);
  if (matchedAlt) {
    return {
      kind: 'book_alternative',
      san: played.san,
      uci,
      afterMoveFen,
      note: matchedAlt.note,
    };
  }

  return {
    kind: 'other',
    san: played.san,
    uci,
    afterMoveFen,
  };
}

export const evaluateWhiteMove = evaluatePlayerMove;

export interface GraphValidationResult {
  valid: boolean;
  errors: string[];
  nodeCount: number;
  decisionCount: number;
  whiteDecisionCount: number;
}

/**
 * Programmatically validates every node, FEN, expectedMove, opponentReply,
 * and commonMistake + refutationSan in an OpeningGraph using chess.js.
 */
export function validateOpeningGraph(
  graph: OpeningGraph,
  rootId: string,
  playerColor?: PlayerColor
): GraphValidationResult {
  const errors: string[] = [];
  const nodes = Object.values(graph);
  let decisionCount = 0;
  const expectedPlayerTurn = playerColor === 'black' ? 'b' : 'w';
  const expectedOpponentTurn = playerColor === 'black' ? 'w' : 'b';

  if (!graph[rootId]) {
    errors.push(`Missing root node "${rootId}".`);
  }

  for (const node of nodes) {
    let chess: Chess;
    try {
      chess = new Chess(node.fen);
    } catch (err) {
      errors.push(`Node "${node.id}" has invalid FEN "${node.fen}": ${String(err)}`);
      continue;
    }

    const expectedId = normalizeFen(chess.fen());
    if (node.id !== expectedId) {
      errors.push(`Node ID "${node.id}" does not match normalized FEN "${expectedId}".`);
    }

    if (chess.turn() !== node.turn) {
      errors.push(
        `Node "${node.id}" turn "${node.turn}" disagrees with FEN turn "${chess.turn()}".`
      );
    }

    if (node.expectedMove) {
      decisionCount += 1;
      if (playerColor && node.turn !== expectedPlayerTurn) {
        errors.push(
          `Node "${node.id}" has expectedMove on "${node.turn}" turn, expected "${expectedPlayerTurn}".`
        );
      }
      const moveTest = new Chess(node.fen);
      try {
        const res = moveTest.move(node.expectedMove.san);
        const uci = toUci(res);
        if (uci !== node.expectedMove.uci) {
          errors.push(
            `Node "${node.id}" expectedMove UCI "${node.expectedMove.uci}" !== "${uci}".`
          );
        }
        if (node.nextNodeId) {
          const target = graph[node.nextNodeId];
          if (!target) {
            errors.push(
              `Node "${node.id}" nextNodeId "${node.nextNodeId}" does not exist in graph.`
            );
          } else if (normalizeFen(moveTest.fen()) !== target.id) {
            errors.push(
              `Node "${node.id}" expectedMove leads to "${normalizeFen(
                moveTest.fen()
              )}", not "${target.id}".`
            );
          }
        }
      } catch {
        errors.push(
          `Node "${node.id}" expectedMove "${node.expectedMove.san}" is illegal.`
        );
      }
    }

    if (node.opponentReplies) {
      if (
        playerColor &&
        node.opponentReplies.length > 0 &&
        node.turn !== expectedOpponentTurn
      ) {
        errors.push(
          `Node "${node.id}" has opponentReplies on "${node.turn}" turn, expected "${expectedOpponentTurn}".`
        );
      }
      for (const reply of node.opponentReplies) {
        const replyTest = new Chess(node.fen);
        try {
          const res = replyTest.move(reply.san);
          const uci = toUci(res);
          if (uci !== reply.uci) {
            errors.push(
              `Node "${node.id}" reply "${reply.san}" UCI "${reply.uci}" !== "${uci}".`
            );
          }
          const target = graph[reply.nextNodeId];
          if (!target) {
            errors.push(
              `Node "${node.id}" reply "${reply.san}" points to missing node "${reply.nextNodeId}".`
            );
          } else if (normalizeFen(replyTest.fen()) !== target.id) {
            errors.push(
              `Node "${node.id}" reply "${reply.san}" leads to "${normalizeFen(
                replyTest.fen()
              )}", not "${target.id}".`
            );
          }
        } catch {
          errors.push(
            `Node "${node.id}" opponentReply "${reply.san}" is illegal.`
          );
        }
      }
    }

    if (node.commonMistakes) {
      for (const mistake of node.commonMistakes) {
        const mistakeTest = new Chess(node.fen);
        try {
          mistakeTest.move(mistake.moveSan);
        } catch {
          errors.push(
            `Node "${node.id}" commonMistake "${mistake.moveSan}" is illegal.`
          );
          continue;
        }

        try {
          mistakeTest.move(mistake.refutationSan);
        } catch {
          errors.push(
            `Node "${node.id}" refutation "${mistake.refutationSan}" after "${mistake.moveSan}" is illegal.`
          );
        }
      }
    }

    if (node.bookAlternatives) {
      for (const alt of node.bookAlternatives) {
        const altTest = new Chess(node.fen);
        try {
          altTest.move(alt.san);
        } catch {
          errors.push(
            `Node "${node.id}" bookAlternative "${alt.san}" is illegal.`
          );
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    nodeCount: nodes.length,
    decisionCount,
    whiteDecisionCount: decisionCount,
  };
}

/**
 * Reconstructs ColdStartContext entries for any White or Black opening deck
 * so the board animates the opponent's immediately preceding move before each decision.
 */
export function buildColdStartMapForDeck({
  openingId,
  playerColor,
  branches,
  graph,
}: {
  openingId: string;
  playerColor: PlayerColor;
  branches: OpeningBranch[];
  graph: OpeningGraph;
}): Record<string, ColdStartContext> {
  const map: Record<string, ColdStartContext> = {};
  const playerTurn = playerColor === 'black' ? 'b' : 'w';

  for (const branch of branches) {
    const chess = new Chess();
    let lastOpponentMove: {
      san: string;
      from: string;
      to: string;
      preFen: string;
      preLastMove: [string, string];
    } | null = null;

    for (let ply = 0; ply < branch.canonicalMoves.length; ply += 1) {
      const san = branch.canonicalMoves[ply];
      const fenBefore = chess.fen();
      const nodeId = normalizeFen(fenBefore);
      const node = graph[nodeId];

      if (
        chess.turn() === playerTurn &&
        node?.expectedMove &&
        !map[nodeId] &&
        lastOpponentMove
      ) {
        map[nodeId] = {
          nodeId,
          openingId,
          playerColor,
          branchId: branch.id,
          branchName: branch.shortName,
          defenseGroup: branch.defenseGroup,
          tier: branch.tier,
          plyIndex: ply,
          poolShare: branch.poolShare,
          moveNumber: chess.moveNumber(),
          preBlackFen: lastOpponentMove.preFen,
          preBlackLastMove: lastOpponentMove.preLastMove,
          blackMoveSan: lastOpponentMove.san,
          blackMoveFrom: lastOpponentMove.from,
          blackMoveTo: lastOpponentMove.to,
          targetFen: fenBefore,
        };
      }

      const prevHist = chess.history({ verbose: true }).at(-1);
      const preLast: [string, string] = prevHist
        ? [prevHist.from, prevHist.to]
        : ['e2', 'e4'];
      const mv = chess.move(san);

      if (mv.color !== playerTurn) {
        lastOpponentMove = {
          san: mv.san,
          from: mv.from,
          to: mv.to,
          preFen: fenBefore,
          preLastMove: preLast,
        };
      }
    }
  }

  return map;
}
