import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  evaluateWhiteMove,
  normalizeFen,
  validateOpeningGraph,
} from '../engine/openingGraph';
import {
  QG_ALL_DECISION_IDS,
  QG_BRANCHES,
  QG_COLD_START_MAP,
  QG_NODES,
  QG_ROOT_FEN,
  QG_ROOT_ID,
} from './queensGambitRepertoire';

describe("Queen's Gambit 10-move repertoire integrity", () => {
  it('passes full programmatic graph validation with chess.js across all 14 branches', () => {
    const result = validateOpeningGraph(QG_NODES, QG_ROOT_ID);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(QG_BRANCHES).toHaveLength(14);
    expect(QG_BRANCHES.filter((b) => b.tier === 1)).toHaveLength(5);
    expect(QG_BRANCHES.filter((b) => b.tier === 2)).toHaveLength(5);
    expect(QG_BRANCHES.filter((b) => b.tier === 3)).toHaveLength(4);
  });

  it('plays every branch legally from 1. d4 d5 2. c4 to its final move', () => {
    for (const branch of QG_BRANCHES) {
      expect(branch.canonicalMoves.slice(0, 3)).toEqual(['d4', 'd5', 'c4']);

      const chess = new Chess();
      for (const san of branch.canonicalMoves) {
        const move = chess.move(san);
        expect(move).toBeTruthy();
      }

      const terminalId = normalizeFen(chess.fen());
      expect(QG_NODES[terminalId]).toBeDefined();
    }
  });

  it('merges shared prefixes into identical normalized FEN node IDs', () => {
    // 1. d4 d5 2. c4 e6 3. Nc3 is shared by QGD Mainline, QGD 3... Be7, and Tarrasch
    const qgdChess = new Chess(QG_ROOT_FEN);
    qgdChess.move('e6');
    qgdChess.move('Nc3');
    const qgdSharedNode = QG_NODES[normalizeFen(qgdChess.fen())];
    expect(qgdSharedNode).toBeDefined();
    expect(qgdSharedNode.opponentReplies?.map((r) => r.san)).toEqual([
      'Nf6',
      'Be7',
      'c5',
    ]);

    // 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 is shared by QGD Exchange and 4... Nxd5
    qgdChess.move('Nf6');
    qgdChess.move('cxd5');
    const qgdRecaptureNode = QG_NODES[normalizeFen(qgdChess.fen())];
    expect(qgdRecaptureNode).toBeDefined();
    expect(qgdRecaptureNode.opponentReplies?.map((r) => r.san)).toEqual([
      'exd5',
      'Nxd5',
    ]);

    // 1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 is shared by Slav, Slav 4... Bf5, and Semi-Slav
    const slavChess = new Chess(QG_ROOT_FEN);
    slavChess.move('c6');
    slavChess.move('Nf3');
    slavChess.move('Nf6');
    slavChess.move('Nc3');
    const slavSharedNode = QG_NODES[normalizeFen(slavChess.fen())];
    expect(slavSharedNode).toBeDefined();
    expect(slavSharedNode.opponentReplies?.map((r) => r.san)).toEqual([
      'dxc4',
      'e6',
      'Bf5',
    ]);

    // 1. d4 d5 2. c4 dxc4 3. Nf3 is shared by QGA Classical and QGA 3... b5?
    const qgaChess = new Chess(QG_ROOT_FEN);
    qgaChess.move('dxc4');
    qgaChess.move('Nf3');
    const qgaSharedNode = QG_NODES[normalizeFen(qgaChess.fen())];
    expect(qgaSharedNode).toBeDefined();
    expect(qgaSharedNode.opponentReplies?.map((r) => r.san)).toEqual(['Nf6', 'b5']);
  });

  it('gives every White decision node a conceptTitle, explanation, and visual shape', () => {
    const whiteNodes = Object.values(QG_NODES).filter(
      (n) => n.turn === 'w' && Boolean(n.expectedMove)
    );
    expect(whiteNodes.length).toBeGreaterThanOrEqual(90);

    for (const node of whiteNodes) {
      expect(node.conceptTitle?.trim().length).toBeGreaterThan(0);
      expect(node.explanation?.trim().length).toBeGreaterThan(0);
      const visualCount =
        (node.arrows?.length ?? 0) + (node.highlights?.length ?? 0);
      expect(visualCount).toBeGreaterThan(0);
    }
  });

  it('triggers every specified refutation accurately on blunder moves', () => {
    const checkMistake = (
      moves: string[],
      orig: 'a1' | `${string}${number}`,
      dest: 'a1' | `${string}${number}`,
      expectedRefutation: string
    ) => {
      const chess = new Chess();
      for (const san of moves) {
        chess.move(san);
      }
      const node = QG_NODES[normalizeFen(chess.fen())];
      expect(node).toBeDefined();
      const res = evaluateWhiteMove(
        node,
        chess.fen(),
        orig as Parameters<typeof evaluateWhiteMove>[2],
        dest as Parameters<typeof evaluateWhiteMove>[3]
      );
      expect(res.kind).toBe('mistake');
      if (res.kind === 'mistake') {
        expect(res.refutationSan).toBe(expectedRefutation);
      }
    };

    // 1. QGD Mainline: 5. Nxd5 -> Qxd5, 6. Nxd5 -> Nxd5
    checkMistake(
      ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5'],
      'c3',
      'd5',
      'Qxd5'
    );
    checkMistake(
      ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'Be7'],
      'c3',
      'd5',
      'Nxd5'
    );

    // 2. QGD 3... Be7: 5. Bg5 -> Bxg5
    checkMistake(
      ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Be7', 'cxd5', 'exd5'],
      'c1',
      'g5',
      'Bxg5'
    );

    // 3. Slav Mainline: 5. e3 -> b5
    checkMistake(
      ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4'],
      'e2',
      'e3',
      'b5'
    );

    // 4. Semi-Slav Meran: 8. O-O -> bxc4
    checkMistake(
      ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7', 'Bd3', 'dxc4', 'Bxc4', 'b5'],
      'e1',
      'g1',
      'bxc4'
    );

    // 5. QGA Classical: 6. dxc5 -> Qxd1+
    checkMistake(
      ['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6', 'Bxc4', 'c5'],
      'd4',
      'c5',
      'Qxd1+'
    );

    // 6. QGA 3... b5?: 4. e3 -> c6
    checkMistake(
      ['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'b5'],
      'e2',
      'e3',
      'c6'
    );

    // 7. Marshall Defense: 6. dxe5 -> Qxd1+
    checkMistake(
      ['d4', 'd5', 'c4', 'Nf6', 'cxd5', 'Nxd5', 'e4', 'Nf6', 'Nc3', 'e5'],
      'd4',
      'e5',
      'Qxd1+'
    );

    // 8. Albin Countergambit: 4. e3 -> Bb4+
    checkMistake(
      ['d4', 'd5', 'c4', 'e5', 'dxe5', 'd4'],
      'e2',
      'e3',
      'Bb4+'
    );

    // 9. QGD 4... Nxd5: 5. Nxd5 -> exd5
    checkMistake(
      ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'Nxd5'],
      'c3',
      'd5',
      'exd5'
    );

    // 10. Slav Early 4... Bf5: 7. Qxb6 -> axb6
    checkMistake(
      ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'Bf5', 'cxd5', 'cxd5', 'Qb3', 'Qb6'],
      'b3',
      'b6',
      'axb6'
    );

    // 11. Tarrasch Defense: 5. Nxd5 -> Qxd5
    checkMistake(
      ['d4', 'd5', 'c4', 'e6', 'Nc3', 'c5', 'cxd5', 'exd5'],
      'c3',
      'd5',
      'Qxd5'
    );

    // 12. Chigorin Defense: 7. dxe5 -> Qxd1+
    checkMistake(
      ['d4', 'd5', 'c4', 'Nc6', 'Nf3', 'Bg4', 'cxd5', 'Bxf3', 'gxf3', 'Qxd5', 'e3', 'e5'],
      'd4',
      'e5',
      'Qxd1+'
    );

    // 13. Baltic Defense: 4. e4 -> Bxe4
    checkMistake(
      ['d4', 'd5', 'c4', 'Bf5', 'cxd5', 'Bxb1'],
      'e2',
      'e4',
      'Bxe4'
    );

    // 14. Austrian Defense: 4. dxc5 -> Qxd1+
    checkMistake(
      ['d4', 'd5', 'c4', 'c5', 'cxd5', 'Qxd5'],
      'd4',
      'c5',
      'Qxd1+'
    );
  });

  it('builds valid 1-ply-prior Random-Entry Cold Start contexts for every White decision node', () => {
    expect(QG_ALL_DECISION_IDS.length).toBeGreaterThanOrEqual(90);

    for (const nodeId of QG_ALL_DECISION_IDS) {
      const ctx = QG_COLD_START_MAP[nodeId];
      expect(ctx).toBeDefined();

      const chess = new Chess(ctx.preBlackFen);
      expect(chess.turn()).toBe('b');

      const blackMove = chess.move(ctx.blackMoveSan);
      expect(blackMove).toBeTruthy();
      expect(blackMove.from).toBe(ctx.blackMoveFrom);
      expect(blackMove.to).toBe(ctx.blackMoveTo);
      expect(normalizeFen(chess.fen())).toBe(nodeId);
    }
  });

  it('validates all curated bookAlternatives SAN moves are strictly legal via chess.js', () => {
    const nodesWithAlts = Object.values(QG_NODES).filter(
      (n) => (n.bookAlternatives?.length ?? 0) > 0
    );
    expect(nodesWithAlts).toHaveLength(11);

    for (const node of nodesWithAlts) {
      for (const alt of node.bookAlternatives ?? []) {
        const chess = new Chess(node.fen);
        const move = chess.move(alt.san);
        expect(move).toBeTruthy();
        expect(alt.note.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
