import { Chess } from 'chess.js';
import {
  buildColdStartMapForDeck,
  normalizeFen,
  toUci,
} from '../engine/openingGraph';
import type {
  BoardArrow,
  BoardHighlight,
  BookAlternative,
  ColdStartContext,
  CommonMistake,
  OpeningBranch,
  OpeningGraph,
  OpeningId,
  RepertoireTier,
} from '../types/opening';

export interface BlackNodeAnnotation {
  conceptTitle: string;
  explanation: string;
  whyNotAlternative?: string;
  arrows: BoardArrow[];
  highlights?: BoardHighlight[];
  commonMistakes?: CommonMistake[];
  bookAlternatives?: BookAlternative[];
}

export interface BlackBranchSpec {
  id: string;
  name: string;
  shortName: string;
  eco: string;
  defenseGroup: string;
  tier: RepertoireTier;
  poolShare: number;
  description: string;
  rootReplySan: string;
  canonicalMoves: string[];
  blackAnnotations: Record<number, BlackNodeAnnotation>;
  terminalAnnotation?: {
    conceptTitle: string;
    explanation: string;
    arrows: BoardArrow[];
    highlights?: BoardHighlight[];
  };
}

export function buildBlackRepertoire({
  openingId,
  rootMovesSan,
  rootTitle,
  rootExplanation,
  branches: specs,
}: {
  openingId: OpeningId;
  rootMovesSan: string[];
  rootTitle: string;
  rootExplanation: string;
  branches: BlackBranchSpec[];
}): {
  rootFen: string;
  rootId: string;
  branches: OpeningBranch[];
  graph: OpeningGraph;
  coldStartMap: Record<string, ColdStartContext>;
  allDecisionIds: string[];
  branchDecisionIds: Record<string, string[]>;
} {
  const rootChess = new Chess();
  for (const san of rootMovesSan) {
    rootChess.move(san);
  }
  const rootFen = rootChess.fen();
  const rootId = normalizeFen(rootFen);

  const graph: OpeningGraph = {
    [rootId]: {
      id: rootId,
      fen: rootFen,
      turn: rootChess.turn(),
      moveNumber: rootChess.moveNumber(),
      openingId,
      playerColor: 'black',
      branchName: rootTitle,
      conceptTitle: rootTitle,
      explanation: rootExplanation,
      ...(rootChess.turn() === 'w' ? { opponentReplies: [] } : {}),
    },
  };

  const branches: OpeningBranch[] = specs.map((spec) => ({
    id: spec.id,
    openingId,
    playerColor: 'black',
    name: spec.name,
    shortName: spec.shortName,
    eco: spec.eco,
    replyGroup: 'other',
    defenseGroup: spec.defenseGroup,
    tier: spec.tier,
    poolShare: spec.poolShare,
    description: spec.description,
    rootReplySan: spec.rootReplySan,
    canonicalMoves: spec.canonicalMoves,
  }));

  const branchDecisionIds: Record<string, string[]> = {};
  const allDecisionSet = new Set<string>();
  const allDecisionIds: string[] = [];

  for (const spec of specs) {
    const chess = new Chess();
    const bDecisions: string[] = [];

    for (let ply = 0; ply < spec.canonicalMoves.length; ply += 1) {
      const san = spec.canonicalMoves[ply];
      const fenBefore = chess.fen();
      const idBefore = normalizeFen(fenBefore);
      const turnBefore = chess.turn();
      const moveNumBefore = chess.moveNumber();

      const moveRes = chess.move(san);
      const fenAfter = chess.fen();
      const idAfter = normalizeFen(fenAfter);
      const uci = toUci(moveRes);

      if (ply < rootMovesSan.length) {
        continue;
      }

      if (turnBefore === 'w') {
        if (!graph[idBefore]) {
          graph[idBefore] = {
            id: idBefore,
            fen: fenBefore,
            turn: 'w',
            moveNumber: moveNumBefore,
            openingId,
            playerColor: 'black',
            branchName: spec.shortName,
            conceptTitle: `Ход белых ${moveNumBefore}. ${moveRes.san}`,
            explanation: `Белые играют ${moveRes.san}.`,
            opponentReplies: [],
          };
        }
        const replies = graph[idBefore].opponentReplies ?? [];
        if (!replies.some((r) => r.san === moveRes.san)) {
          replies.push({
            san: moveRes.san,
            uci,
            nextNodeId: idAfter,
            weight: spec.poolShare,
          });
        }
        graph[idBefore].opponentReplies = replies;
      } else {
        const ann = spec.blackAnnotations[ply];
        if (!graph[idBefore] || !graph[idBefore].expectedMove) {
          graph[idBefore] = {
            ...(graph[idBefore] ?? {}),
            id: idBefore,
            fen: fenBefore,
            turn: 'b',
            moveNumber: moveNumBefore,
            openingId,
            playerColor: 'black',
            branchName: spec.shortName,
            conceptTitle:
              ann?.conceptTitle ?? `Ход ${moveNumBefore}... ${moveRes.san}`,
            explanation:
              ann?.explanation ??
              `Точный ответ чёрных ${moveNumBefore}... ${moveRes.san}.`,
            whyNotAlternative: ann?.whyNotAlternative,
            expectedMove: {
              san: moveRes.san,
              uci,
            },
            nextNodeId: idAfter,
            arrows: ann?.arrows ?? [
              { orig: moveRes.from, dest: moveRes.to, brush: 'green' },
            ],
            highlights: ann?.highlights,
            commonMistakes: ann?.commonMistakes,
            bookAlternatives: ann?.bookAlternatives,
          };
        } else {
          // Merge extra mistakes/alternatives if multiple branches share this Black decision
          if (ann?.commonMistakes?.length) {
            const existing = graph[idBefore].commonMistakes ?? [];
            for (const m of ann.commonMistakes) {
              if (!existing.some((e) => e.moveSan === m.moveSan)) {
                existing.push(m);
              }
            }
            graph[idBefore].commonMistakes = existing;
          }
          if (ann?.bookAlternatives?.length) {
            const existing = graph[idBefore].bookAlternatives ?? [];
            for (const a of ann.bookAlternatives) {
              if (!existing.some((e) => e.san === a.san)) {
                existing.push(a);
              }
            }
            graph[idBefore].bookAlternatives = existing;
          }
        }

        bDecisions.push(idBefore);
        if (!allDecisionSet.has(idBefore)) {
          allDecisionSet.add(idBefore);
          allDecisionIds.push(idBefore);
        }
      }

      if (ply === spec.canonicalMoves.length - 1 && !graph[idAfter]) {
        graph[idAfter] = {
          id: idAfter,
          fen: fenAfter,
          turn: chess.turn(),
          moveNumber: chess.moveNumber(),
          openingId,
          playerColor: 'black',
          branchName: spec.shortName,
          conceptTitle:
            spec.terminalAnnotation?.conceptTitle ??
            `Табия: ${spec.shortName}`,
          explanation:
            spec.terminalAnnotation?.explanation ??
            `Ключевая позиция линии «${spec.shortName}» достигнута.`,
          arrows: spec.terminalAnnotation?.arrows,
          highlights: spec.terminalAnnotation?.highlights,
        };
      }
    }

    branchDecisionIds[spec.id] = bDecisions;
  }

  const coldStartMap = buildColdStartMapForDeck({
    openingId,
    playerColor: 'black',
    branches,
    graph,
  });

  return {
    rootFen,
    rootId,
    branches,
    graph,
    coldStartMap,
    allDecisionIds,
    branchDecisionIds,
  };
}
