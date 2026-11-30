import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { OPENINGS_REGISTRY } from '../data/openingsRegistry';
import {
  QG_ALL_DECISION_IDS,
  QG_COLD_START_MAP,
  QG_NODES,
  QG_ROOT_ID,
} from '../data/queensGambitRepertoire';
import { getLegalDests, getTurnColorFromFen } from './openingGraph';
import { gradeNodeWithFsrs } from './progressStore';
import { buildWeakSpotSession, createSessionState, submitSessionCardOutcome } from './sessionQueue';
import {
  buildSparringBook,
  classifyWhiteMove,
  findCrossDeckMatchForMove,
  formatMoveLogLabel,
  getSparringBookMoves,
  selectWeightedReply,
} from './sparringEngine';
import { stockfishEngine } from './stockfishWorker';

describe('sparringEngine & Stockfish fallback behavior', () => {
  it('classifies White moves accurately by book match and centipawn loss', () => {
    expect(classifyWhiteMove({ isBookMove: true, cpLoss: 80 })).toBe('theory');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 20 })).toBe('excellent');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 35 })).toBe('excellent');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 75 })).toBe('inaccuracy');
    expect(classifyWhiteMove({ isBookMove: false, cpLoss: 150 })).toBe('mistake');
  });

  it('selects weighted opponent replies respecting focus filter and mastery bonus', () => {
    const replies = QG_NODES[QG_ROOT_ID].opponentReplies ?? [];
    expect(replies.length).toBe(8);

    const slavReply = selectWeightedReply(replies, {}, '2... c6');
    expect(slavReply?.san).toBe('c6');

    const rollZero = selectWeightedReply(replies, {}, 'all', () => 0);
    expect(rollZero?.san).toBe(replies[0].san);

    const rollHigh = selectWeightedReply(replies, {}, 'all', () => 0.9999);
    expect(rollHigh?.san).toBe(replies[replies.length - 1].san);
  });

  it('triggers off-book deviation in deviate style when probability is 1', async () => {
    // At move 3 after 1. d4 d5 2. c4 e6 3. Nc3, book replies are Nf6 and Be7
    const fen = 'rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq - 1 3';
    const res = await stockfishEngine.getOpponentMove(fen, 'deviate', {
      alreadyDeviated: false,
      deviationProbability: 1,
    });
    expect(res.san).toBeTruthy();
    expect(res.isDeviation).toBe(true);
    expect(res.isBook).toBe(false);
  });

  it('builds targeted weak-spot sessions that still honor Zero-Echo cooldowns', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const prog = gradeNodeWithFsrs({}, QG_ALL_DECISION_IDS[0], Rating.Again, 9000, now).nextProgress;

    const cards = buildWeakSpotSession({
      weakNodeIds: [QG_ALL_DECISION_IDS[0]],
      allNodeIds: QG_ALL_DECISION_IDS,
      progress: prog,
      coldStartMap: QG_COLD_START_MAP,
    });

    expect(cards.length).toBeGreaterThanOrEqual(4);
    let state = createSessionState(cards);
    const firstId = state.currentCard!.nodeId;
    state = submitSessionCardOutcome(state, {
      passedCleanly: false,
      isTeachStep: false,
      latencyMs: 5000,
    });

    expect(state.currentCard?.nodeId).not.toBe(firstId);
    expect(state.pendingEchoQueue).toHaveLength(1);
  });

  it('keeps Queen’s Gambit 1. d4 -> 1... d5 -> 2. c4 strictly in book from move 1', async () => {
    const qgDeck = OPENINGS_REGISTRY.find((d) => d.id === 'queens-gambit')!;
    const book = buildSparringBook(qgDeck, 'all');

    const chess = new Chess();
    chess.move('d4');
    const bookAfterD4 = getSparringBookMoves(book, chess.fen());
    expect(bookAfterD4.some((m) => m.san === 'd5')).toBe(true);

    const oppReply1 = await stockfishEngine.getOpponentMove(chess.fen(), 'deviate', {
      bookMoves: bookAfterD4,
      allowDeviation: false,
      plyIndex: 1,
      minDeviationPly: qgDeck.rootMovesSan.length,
    });
    expect(oppReply1.san).toBe('d5');
    expect(oppReply1.isBook).toBe(true);
    expect(oppReply1.isDeviation).toBe(false);

    chess.move(oppReply1.san);
    chess.move('c4');
    const bookAfterC4 = getSparringBookMoves(book, chess.fen());
    expect(bookAfterC4.length).toBeGreaterThan(0);

    const oppReply2 = await stockfishEngine.getOpponentMove(chess.fen(), 'book_only', {
      bookMoves: bookAfterC4,
      allowDeviation: false,
      plyIndex: 3,
      minDeviationPly: qgDeck.rootMovesSan.length,
    });
    expect(oppReply2.isBook).toBe(true);
    expect(oppReply2.isDeviation).toBe(false);
  });

  it('keeps Black Sicilian Najdorf 1. e4 -> 1... c5 -> 2. Nf3 in book from move 1', async () => {
    const najdorfDeck = OPENINGS_REGISTRY.find((d) => d.id === 'sicilian-najdorf')!;
    const book = buildSparringBook(najdorfDeck, 'all');

    const chess = new Chess();
    const bookStart = getSparringBookMoves(book, chess.fen());
    expect(bookStart.some((m) => m.san === 'e4')).toBe(true);

    const opp1 = await stockfishEngine.getOpponentMove(chess.fen(), 'deviate', {
      bookMoves: bookStart,
      allowDeviation: false,
      plyIndex: 0,
      minDeviationPly: najdorfDeck.rootMovesSan.length,
    });
    expect(opp1.san).toBe('e4');
    expect(opp1.isBook).toBe(true);
    expect(opp1.isDeviation).toBe(false);

    chess.move('e4');
    const bookAfterE4 = getSparringBookMoves(book, chess.fen());
    expect(bookAfterE4.some((m) => m.san === 'c5')).toBe(true);

    chess.move('c5');
    const bookAfterC5 = getSparringBookMoves(book, chess.fen());
    expect(bookAfterC5.some((m) => m.san === 'Nf3')).toBe(true);
  });

  it('flags player deviation (e.g. 2. c3 instead of 2. c4) with expected book move c4', () => {
    const qgDeck = OPENINGS_REGISTRY.find((d) => d.id === 'queens-gambit')!;
    const book = buildSparringBook(qgDeck, 'all');

    const chess = new Chess();
    chess.move('d4');
    chess.move('d5');
    const bookMoves = getSparringBookMoves(book, chess.fen());
    expect(bookMoves.map((m) => m.san)).toEqual(['c4']);
    expect(bookMoves.some((m) => m.san === 'c3')).toBe(false);
  });

  it('formats move-log labels cleanly from 0-based ply index (1. d4, 1... d5, 2. c4, 2... e6)', () => {
    expect(formatMoveLogLabel(0, 'd4')).toBe('1. d4');
    expect(formatMoveLogLabel(1, 'd5')).toBe('1... d5');
    expect(formatMoveLogLabel(2, 'c4')).toBe('2. c4');
    expect(formatMoveLogLabel(3, 'e6')).toBe('2... e6');
  });

  it('unlocks White legal dests (including c2 -> c4) after 1. d4 d5 and keeps 2. c4 in book', async () => {
    const qgDeck = OPENINGS_REGISTRY.find((d) => d.id === 'queens-gambit')!;
    const book = buildSparringBook(qgDeck, 'all');

    const chess = new Chess();
    chess.move('d4');
    const opp = await stockfishEngine.getOpponentMove(chess.fen(), 'deviate', {
      bookMoves: getSparringBookMoves(book, chess.fen()),
      allowDeviation: false,
      plyIndex: 1,
      minDeviationPly: qgDeck.rootMovesSan.length,
    });
    expect(opp.san).toBe('d5');
    chess.move(opp.san);

    const fenBeforeC4 = chess.fen();
    expect(getTurnColorFromFen(fenBeforeC4)).toBe('white');
    const dests = getLegalDests(fenBeforeC4);
    expect(dests.get('c2')).toContain('c4');

    const bookBeforeC4 = getSparringBookMoves(book, fenBeforeC4);
    expect(bookBeforeC4.some((m) => m.san === 'c4')).toBe(true);
  });

  it('detects cross-deck match when playing 2... Nc6 in Dragon instead of 2... d6', () => {
    const dragonDeck = OPENINGS_REGISTRY.find((d) => d.id === 'sicilian-dragon')!;
    const dragonBook = buildSparringBook(dragonDeck, 'all');

    const chess = new Chess();
    chess.move('e4');
    chess.move('c5');
    chess.move('Nf3');
    const fenBeforeMove2 = chess.fen();

    const expectedInDragon = getSparringBookMoves(dragonBook, fenBeforeMove2);
    expect(expectedInDragon.map((m) => m.san)).toEqual(['d6']);

    const crossMatch = findCrossDeckMatchForMove(
      dragonDeck,
      fenBeforeMove2,
      'Nc6',
      OPENINGS_REGISTRY
    );
    expect(crossMatch).not.toBeNull();
    expect(crossMatch?.playerColor).toBe('black');
    expect(['sicilian-accelerated-dragon', 'sicilian-taimanov']).toContain(
      crossMatch?.id
    );
  });
});
