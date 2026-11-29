import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { OPENINGS_REGISTRY, getNodeInDeck } from '../data/openingsRegistry';
import {
  getLegalDests,
  getTurnColorFromFen,
  isPlayerTurnAtPly,
  normalizeFen,
} from '../engine/openingGraph';

describe('Black piece interaction, parity & scoped deck lookup (v0.14.2)', () => {
  it('computes turnColor === "black" and non-empty Black legal dests for 1. e4 c5 2. Nf3', () => {
    const chess = new Chess();
    chess.move('e4');
    chess.move('c5');
    chess.move('Nf3');
    const fen = chess.fen();

    expect(getTurnColorFromFen(fen)).toBe('black');

    const dests = getLegalDests(fen);
    expect(dests.size).toBeGreaterThan(0);
    expect(dests.get('b8')).toEqual(expect.arrayContaining(['a6', 'c6']));
    expect(dests.get('d7')).toEqual(expect.arrayContaining(['d6', 'd5']));
    expect(dests.get('e7')).toEqual(expect.arrayContaining(['e6', 'e5']));
    // White squares must not have legal dests when it is Black to move
    expect(dests.get('f3')).toBeUndefined();
  });

  it('identifies odd plies as player turn for Black decks and even plies for White decks', () => {
    expect(isPlayerTurnAtPly(0, 'black')).toBe(false);
    expect(isPlayerTurnAtPly(1, 'black')).toBe(true);
    expect(isPlayerTurnAtPly(2, 'black')).toBe(false);
    expect(isPlayerTurnAtPly(3, 'black')).toBe(true);

    expect(isPlayerTurnAtPly(0, 'white')).toBe(true);
    expect(isPlayerTurnAtPly(1, 'white')).toBe(false);
    expect(isPlayerTurnAtPly(2, 'white')).toBe(true);
  });

  it('resolves shared FEN 1. e4 c5 2. Nf3 strictly within the selected deck', () => {
    const chess = new Chess();
    chess.move('e4');
    chess.move('c5');
    chess.move('Nf3');
    const sharedNodeId = normalizeFen(chess.fen());

    const najdorfDeck = OPENINGS_REGISTRY.find((d) => d.id === 'sicilian-najdorf');
    const accDragonDeck = OPENINGS_REGISTRY.find(
      (d) => d.id === 'sicilian-accelerated-dragon'
    );

    expect(najdorfDeck).toBeDefined();
    expect(accDragonDeck).toBeDefined();

    const najdorfNode = getNodeInDeck(najdorfDeck!, sharedNodeId);
    const accDragonNode = getNodeInDeck(accDragonDeck!, sharedNodeId);

    expect(najdorfNode?.openingId).toBe('sicilian-najdorf');
    expect(najdorfNode?.expectedMove?.san).toBe('d6');

    expect(accDragonNode?.openingId).toBe('sicilian-accelerated-dragon');
    expect(accDragonNode?.expectedMove?.san).toBe('Nc6');
  });
});
