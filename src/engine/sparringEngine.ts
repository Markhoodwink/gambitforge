import type { OpponentReply, ProgressMap } from '../types/opening';

export type SparringFocus =
  | 'all'
  | 'weak'
  | '2... e6'
  | '2... c6'
  | '2... dxc4'
  | '2... Nf6'
  | '2... e5';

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
