import { Chess } from 'chess.js';
import type { OpeningDeck, OpponentReply, ProgressMap } from '../types/opening';
import { normalizeFen, toUci } from './openingGraph';

export type SparringFocus =
  | 'all'
  | 'weak'
  | '2... e6'
  | '2... c6'
  | '2... dxc4'
  | '2... Nf6'
  | '2... e5';

export type SparringTheoryStatus =
  | 'in_book'
  | 'book_completed'
  | 'opponent_deviated'
  | 'player_deviated';

export interface SparringBookMove {
  san: string;
  uci: string;
  weight: number;
  branchIds: string[];
  nextNodeId: string;
}

export function getMoveNumberFromPlyIndex(plyIndex: number): number {
  return Math.floor(plyIndex / 2) + 1;
}

export function formatMoveLogLabel(plyIndex: number, san: string): string {
  const moveNum = getMoveNumberFromPlyIndex(plyIndex);
  return plyIndex % 2 === 0 ? `${moveNum}. ${san}` : `${moveNum}... ${san}`;
}

export type MoveQuality = 'theory' | 'excellent' | 'inaccuracy' | 'mistake';

export interface SparringMoveRecord {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  isBook: boolean;
  isDeviation: boolean;
  evalBeforeCp?: number;
  evalAfterCp?: number;
  bestMoveUci?: string;
  bestMoveSan?: string;
  quality?: MoveQuality;
  missedNodeId?: string;
}

export function classifyWhiteMove({
  isBookMove,
  cpLoss,
}: {
  isBookMove: boolean;
  cpLoss: number;
}): MoveQuality {
  if (isBookMove) return 'theory';
  if (cpLoss <= 35) return 'excellent';
  if (cpLoss <= 120) return 'inaccuracy';
  return 'mistake';
}

const FOCUS_TO_REPLY_SAN: Partial<Record<SparringFocus, string>> = {
  '2... e6': 'e6',
  '2... c6': 'c6',
  '2... dxc4': 'dxc4',
  '2... Nf6': 'Nf6',
  '2... e5': 'e5',
};

export function selectWeightedReply(
  replies: OpponentReply[],
  progress: ProgressMap,
  focus: SparringFocus,
  randomFn: () => number = Math.random
): OpponentReply | null {
  if (replies.length === 0) return null;

  const focusSan = FOCUS_TO_REPLY_SAN[focus];
  if (focusSan) {
    const exact = replies.find((r) => r.san === focusSan);
    if (exact) return exact;
  }

  const weighted = replies.map((reply) => {
    const rec = progress[reply.nextNodeId];
    const isWeak =
      !rec || rec.attempts === 0 || rec.lapses > 0 || rec.status === 'learning';
    const multiplier = focus === 'weak' ? (isWeak ? 2.5 : 0.6) : isWeak ? 1.4 : 1;
    return {
      reply,
      weight: Math.max(0.01, reply.weight * multiplier),
    };
  });

  const total = weighted.reduce((acc, item) => acc + item.weight, 0);
  let roll = randomFn() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.reply;
  }
  return weighted[weighted.length - 1].reply;
}

export function buildSparringBook(
  deck: OpeningDeck,
  focus: SparringFocus = 'all'
): Map<string, SparringBookMove[]> {
  const book = new Map<string, SparringBookMove[]>();
  const focusSan = FOCUS_TO_REPLY_SAN[focus];

  let selectedBranches = deck.branches;
  if (focus !== 'all' && focus !== 'weak') {
    const filtered = deck.branches.filter((b) =>
      focusSan
        ? b.rootReplySan === focusSan
        : b.defenseGroup === focus || b.id === focus || b.rootReplySan === focus
    );
    if (filtered.length > 0) {
      selectedBranches = filtered;
    }
  }

  for (const branch of selectedBranches) {
    const chess = new Chess();
    const branchWeight = Math.max(1, branch.poolShare || 1);

    for (const san of branch.canonicalMoves) {
      const key = normalizeFen(chess.fen());
      let moveRes;
      try {
        moveRes = chess.move(san);
      } catch {
        break;
      }
      if (!moveRes) break;

      const uci = toUci(moveRes);
      const nextNodeId = normalizeFen(chess.fen());
      const list = book.get(key) ?? [];
      const existing = list.find((m) => m.san === moveRes.san);
      if (existing) {
        existing.weight += branchWeight;
        if (!existing.branchIds.includes(branch.id)) {
          existing.branchIds.push(branch.id);
        }
      } else {
        list.push({
          san: moveRes.san,
          uci,
          weight: branchWeight,
          branchIds: [branch.id],
          nextNodeId,
        });
      }
      book.set(key, list);
    }
  }

  return book;
}

export function getSparringBookMoves(
  book: Map<string, SparringBookMove[]>,
  fen: string
): SparringBookMove[] {
  return book.get(normalizeFen(fen)) ?? [];
}

export function pickWeightedBookMove(
  moves: SparringBookMove[],
  progress: ProgressMap,
  focus: SparringFocus,
  randomFn: () => number = Math.random
): SparringBookMove | null {
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const weighted = moves.map((move) => {
    const rec = progress[move.nextNodeId];
    const isWeak =
      !rec || rec.attempts === 0 || rec.lapses > 0 || rec.status === 'learning';
    const multiplier = focus === 'weak' ? (isWeak ? 2.5 : 0.6) : isWeak ? 1.4 : 1;
    return {
      move,
      weight: Math.max(0.01, move.weight * multiplier),
    };
  });

  const total = weighted.reduce((acc, item) => acc + item.weight, 0);
  let roll = randomFn() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.move;
  }
  return weighted[weighted.length - 1].move;
}

export function findCrossDeckMatchForMove(
  activeDeck: OpeningDeck,
  fenBefore: string,
  playedSan: string,
  registry: OpeningDeck[]
): OpeningDeck | null {
  for (const deck of registry) {
    if (deck.id === activeDeck.id) continue;
    if (deck.playerColor !== activeDeck.playerColor) continue;
    const book = buildSparringBook(deck, 'all');
    const moves = getSparringBookMoves(book, fenBefore);
    if (moves.some((m) => m.san === playedSan)) {
      return deck;
    }
  }
  return null;
}
