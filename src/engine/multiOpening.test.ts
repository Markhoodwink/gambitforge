import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import {
  OPENINGS_REGISTRY,
  OPENING_FAMILIES,
  QUEENS_GAMBIT_DECK,
  getAllBranchDecisionIds,
  getAllBranches,
  getAllColdStartMap,
  getAllDecisionIds,
  getDecksInFamily,
  getFamilyForDeck,
  getFamilyMasteryStats,
} from '../data/openingsRegistry';
import { gradeNodeWithFsrs } from './progressStore';
import {
  QG_ALL_DECISION_IDS,
  QG_COLD_START_MAP,
} from '../data/queensGambitRepertoire';
import { analyzeGamesForLeaks } from './gameLeakAnalyzer';
import {
  buildColdStartMapForDeck,
  evaluatePlayerMove,
  normalizeFen,
  validateOpeningGraph,
} from './openingGraph';
import {
  buildSmartSessionQueue,
  resolveScopeNodeIds,
} from './sessionQueue';
import type {
  ExternalGame,
  OpeningBranch,
  OpeningDeck,
  OpeningNode,
  ProgressMap,
} from '../types/opening';

function buildSicilianTestDeck(): {
  deck: OpeningDeck;
  decisionIds: string[];
} {
  // Root after 1. e4 c5 2. Nf3 d6 (White to move with 3. d4)
  const chess = new Chess();
  const rootMoves = ['e4', 'c5', 'Nf3', 'd6'];
  for (const m of rootMoves) chess.move(m);
  const rootFen = chess.fen();
  const rootId = normalizeFen(rootFen);

  // White plays 3. d4 -> Black's decision: 3... cxd4
  const afterD4 = new Chess(rootFen);
  afterD4.move('d4');
  const node1Fen = afterD4.fen();
  const node1Id = normalizeFen(node1Fen);

  // Black plays 3... cxd4 -> White plays 4. Nxd4
  const afterCxd4 = new Chess(node1Fen);
  afterCxd4.move('cxd4');
  const node1AfterFen = afterCxd4.fen();
  const node1AfterId = normalizeFen(node1AfterFen);

  // White plays 4. Nxd4 -> Black's decision: 4... Nf6
  const afterNxd4 = new Chess(node1AfterFen);
  afterNxd4.move('Nxd4');
  const node2Fen = afterNxd4.fen();
  const node2Id = normalizeFen(node2Fen);

  // Black plays 4... Nf6 -> White plays 5. Nc3
  const afterNf6 = new Chess(node2Fen);
  afterNf6.move('Nf6');
  const node2AfterFen = afterNf6.fen();
  const node2AfterId = normalizeFen(node2AfterFen);

  // White plays 5. Nc3 -> Black's decision: 5... a6
  const afterNc3 = new Chess(node2AfterFen);
  afterNc3.move('Nc3');
  const node3Fen = afterNc3.fen();
  const node3Id = normalizeFen(node3Fen);

  // Black plays 5... a6 (terminal for fixture)
  const afterA6 = new Chess(node3Fen);
  afterA6.move('a6');
  const node3AfterFen = afterA6.fen();
  const node3AfterId = normalizeFen(node3AfterFen);

  // Curated blunder on 3... Nc6? -> White plays 4. d5
  const afterBlunder = new Chess(node1Fen);
  afterBlunder.move('Nc6');
  afterBlunder.move('d5');

  const graph: Record<string, OpeningNode> = {
    [rootId]: {
      id: rootId,
      fen: rootFen,
      turn: 'w',
      moveNumber: 3,
      openingId: 'sicilian-test',
      playerColor: 'black',
      branchName: 'Сицилианская: Найдорф',
      conceptTitle: 'Открытая сицилианская',
      explanation: 'Белые играют 3. d4.',
      opponentReplies: [{ san: 'd4', uci: 'd2d4', nextNodeId: node1Id, weight: 100 }],
    },
    [node1Id]: {
      id: node1Id,
      fen: node1Fen,
      turn: 'b',
      moveNumber: 3,
      openingId: 'sicilian-test',
      playerColor: 'black',
      branchName: 'Сицилианская: Найдорф',
      conceptTitle: 'Размен центра на d4',
      explanation: 'Чёрные бьют 3... cxd4, получая полуоткрытую линию c.',
      expectedMove: {
        san: 'cxd4',
        uci: 'c5d4',
      },
      bookAlternatives: [
        { san: 'Nf6', note: 'Контратака на e4 возможна, но точнее сначала cxd4.' },
      ],
      commonMistakes: [
        {
          moveSan: 'Nc6',
          refutationSan: 'd5',
          reason: 'После d5 конь вынужден отступать с потерей темпа.',
        },
      ],
    },
    [node1AfterId]: {
      id: node1AfterId,
      fen: node1AfterFen,
      turn: 'w',
      moveNumber: 4,
      openingId: 'sicilian-test',
      playerColor: 'black',
      branchName: 'Сицилианская: Найдорф',
      conceptTitle: 'Взятие конём 4. Nxd4',
      explanation: 'Белые отыгрывают пешку.',
      opponentReplies: [{ san: 'Nxd4', uci: 'f3d4', nextNodeId: node2Id, weight: 100 }],
    },
    [node2Id]: {
      id: node2Id,
      fen: node2Fen,
      turn: 'b',
      moveNumber: 4,
      openingId: 'sicilian-test',
      playerColor: 'black',
      branchName: 'Сицилианская: Найдорф',
      conceptTitle: 'Развитие 4... Nf6',
      explanation: 'Конь атакует пешку e4.',
      expectedMove: {
        san: 'Nf6',
        uci: 'g8f6',
      },
    },
    [node2AfterId]: {
      id: node2AfterId,
      fen: node2AfterFen,
      turn: 'w',
      moveNumber: 5,
      openingId: 'sicilian-test',
      playerColor: 'black',
      branchName: 'Сицилианская: Найдорф',
      conceptTitle: 'Защита 5. Nc3',
      explanation: 'Белые защищают e4.',
      opponentReplies: [{ san: 'Nc3', uci: 'b1c3', nextNodeId: node3Id, weight: 100 }],
    },
    [node3Id]: {
      id: node3Id,
      fen: node3Fen,
      turn: 'b',
      moveNumber: 5,
      openingId: 'sicilian-test',
      playerColor: 'black',
      branchName: 'Сицилианская: Найдорф',
      conceptTitle: 'Вариант Найдорфа (5... a6)',
      explanation: 'Профилактика поля b5.',
      expectedMove: {
        san: 'a6',
        uci: 'a7a6',
      },
    },
    [node3AfterId]: {
      id: node3AfterId,
      fen: node3AfterFen,
      turn: 'w',
      moveNumber: 6,
      openingId: 'sicilian-test',
      playerColor: 'black',
      branchName: 'Сицилианская: Найдорф',
      conceptTitle: 'Табия Найдорфа',
      explanation: 'Основная позиция варианта Найдорфа.',
    },
  };

  const branches: OpeningBranch[] = [
    {
      id: 'sicilian-najdorf-test',
      openingId: 'sicilian-test',
      playerColor: 'black',
      name: 'Сицилианская: Найдорф',
      shortName: 'Найдорф (5... a6)',
      eco: 'B90',
      replyGroup: 'other',
      defenseGroup: 'najdorf',
      description: 'Тестовый вариант Найдорфа.',
      tier: 1,
      poolShare: 40,
      rootReplySan: 'd4',
      canonicalMoves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
    },
  ];

  const coldStartMap = buildColdStartMapForDeck({
    openingId: 'sicilian-test',
    playerColor: 'black',
    branches,
    graph,
  });

  const deck: OpeningDeck = {
    id: 'sicilian-test',
    familyId: 'sicilian-test',
    title: 'Сицилианская защита (тест)',
    shortTitle: 'Сицилианская',
    subtitle: '1. e4 c5',
    playerColor: 'black',
    ecoRange: 'B20–B99',
    description: 'Тестовая колода сицилианской защиты.',
    rootFen,
    rootId,
    rootMovesSan: rootMoves,
    defenseGroups: [{ id: 'najdorf', label: 'Найдорф (5... a6)' }],
    branches,
    graph,
    coldStartMap,
    middlegamePlans: {},
    allDecisionIds: [node1Id, node2Id, node3Id],
    branchDecisionIds: {
      'sicilian-najdorf-test': [node1Id, node2Id, node3Id],
    },
  };

  return { deck, decisionIds: [node1Id, node2Id, node3Id] };
}

describe('Multi-opening & color-agnostic engine (Sprint 12)', () => {
  it('validates a Black opening graph and evaluates Black moves symmetrically', () => {
    const { deck, decisionIds } = buildSicilianTestDeck();
    const validation = validateOpeningGraph(deck.graph, deck.rootId, 'black');
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);

    const node1 = deck.graph[decisionIds[0]];
    expect(node1.turn).toBe('b');

    // Expected Black move 3... cxd4
    const good = evaluatePlayerMove(node1, node1.fen, 'c5', 'd4');
    expect(good.kind).toBe('expected');

    // Curated blunder 3... Nc6
    const mistake = evaluatePlayerMove(node1, node1.fen, 'b8', 'c6');
    expect(mistake.kind).toBe('mistake');
    if (mistake.kind === 'mistake') {
      expect(mistake.refutationSan).toBe('d5');
    }

    // Curated bookAlternative 3... Nf6
    const alt = evaluatePlayerMove(node1, node1.fen, 'g8', 'f6');
    expect(alt.kind).toBe('book_alternative');

    // Cold-start map records black color & move numbers
    const ctx1 = deck.coldStartMap[decisionIds[0]];
    expect(ctx1.playerColor).toBe('black');
    expect(ctx1.openingId).toBe('sicilian-test');
    expect(ctx1.moveNumber).toBe(3);
  });

  it('builds mixed White+Black queues and isolates a single opening scope', () => {
    const { deck, decisionIds } = buildSicilianTestDeck();
    const combinedIds = [...QG_ALL_DECISION_IDS, ...decisionIds];
    const combinedBranches = [...QUEENS_GAMBIT_DECK.branches, ...deck.branches];
    const combinedBranchDecisions = {
      ...QUEENS_GAMBIT_DECK.branchDecisionIds,
      ...deck.branchDecisionIds,
    };
    const combinedColdStart = {
      ...QG_COLD_START_MAP,
      ...deck.coldStartMap,
    };
    const emptyProgress: ProgressMap = {};

    // Isolated Black opening scope
    const sicilianScope = resolveScopeNodeIds({
      scope: { kind: 'opening', openingId: 'sicilian-test' },
      allNodeIds: combinedIds,
      branches: combinedBranches,
      branchDecisionIds: combinedBranchDecisions,
    });
    expect(sicilianScope.focusedNodeIds).toEqual(decisionIds);
    expect(sicilianScope.scopeBranchIds).toEqual(['sicilian-najdorf-test']);

    const isolatedQueue = buildSmartSessionQueue({
      allNodeIds: combinedIds,
      progress: emptyProgress,
      coldStartMap: combinedColdStart,
      remainingNewToday: 6,
      scopeNodeIds: sicilianScope.focusedNodeIds,
      otherNodeIds: sicilianScope.otherNodeIds,
      interleaveFocused: false,
      trainingFormat: 'single',
      branchDecisionIds: combinedBranchDecisions,
      scopeBranchIds: sicilianScope.scopeBranchIds,
    });

    expect(isolatedQueue.length).toBeGreaterThan(0);
    for (const card of isolatedQueue) {
      if (card.nodeId) {
        expect(decisionIds).toContain(card.nodeId);
      }
    }
  });

  it('detects Black repertoire leaks and transpositions across multi-opening decks', () => {
    const { deck, decisionIds } = buildSicilianTestDeck();
    const decks = [QUEENS_GAMBIT_DECK, deck];

    const games: ExternalGame[] = [
      {
        id: 'black-leak-1',
        platform: 'lichess',
        url: 'https://lichess.org/black1',
        date: '2026-11-29T10:00:00.000Z',
        result: 'loss',
        opponent: 'WhitePlayer',
        opponentRating: 1700,
        timeClass: 'blitz',
        userColor: 'black',
        // Plays 3... Nc6 (curated mistake) instead of 3... cxd4
        movesSan: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'Nc6'],
      },
      {
        id: 'black-transposition-1',
        platform: 'lichess',
        url: 'https://lichess.org/black2',
        date: '2026-11-29T11:00:00.000Z',
        result: 'win',
        opponent: 'WhitePlayer2',
        opponentRating: 1720,
        timeClass: 'blitz',
        userColor: 'black',
        // Plays 3... Nf6 (bookAlternative) then 4. Nc3 cxd4 -> transposes!
        movesSan: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'Nf6', 'Nc3', 'cxd4', 'Nxd4', 'a6'],
      },
    ];

    const report = analyzeGamesForLeaks(games, decks);
    expect(report.totalGames).toBe(2);
    expect(report.leaks.length).toBe(1);
    expect(report.leaks[0]).toMatchObject({
      gameId: 'black-leak-1',
      nodeId: decisionIds[0],
      openingId: 'sicilian-test',
      userColor: 'black',
      playedSan: 'Nc6',
      expectedSan: 'cxd4',
      verificationStatus: 'curated_mistake',
    });
  });

  it('covers 100% of registered decks in OPENING_FAMILIES, aggregates family stats, and builds family-scoped queues', () => {
    const familyDeckIds = OPENING_FAMILIES.flatMap((f) => f.deckIds);
    expect(new Set(familyDeckIds).size).toBe(OPENINGS_REGISTRY.length);
    for (const deck of OPENINGS_REGISTRY) {
      expect(familyDeckIds).toContain(deck.id);
      const family = getFamilyForDeck(deck.id);
      expect(family).toBeDefined();
      expect(family?.id).toBe(deck.familyId);
    }

    const sicilianDecks = getDecksInFamily('sicilian-defense');
    expect(sicilianDecks).toHaveLength(5);

    const sicilianUniqueIds = getAllDecisionIds(
      sicilianDecks.map((d) => d.id)
    );
    expect(sicilianUniqueIds).toHaveLength(196);

    const now = new Date('2026-11-30T10:00:00.000Z');
    const past = new Date('2026-11-29T10:00:00.000Z');
    let progress: ProgressMap = {};
    // Learn 2 Sicilian cards (1 mastered-like / easy, 1 lapsed) and 1 Queen's Gambit card
    progress = gradeNodeWithFsrs(progress, sicilianUniqueIds[0], Rating.Easy, 1200, now).nextProgress;
    progress = gradeNodeWithFsrs(progress, sicilianUniqueIds[1], Rating.Again, 3500, past).nextProgress;
    progress = gradeNodeWithFsrs(progress, QG_ALL_DECISION_IDS[0], Rating.Easy, 1200, now).nextProgress;

    const familyStats = getFamilyMasteryStats('sicilian-defense', progress, now);
    expect(familyStats.total).toBe(196);
    expect(familyStats.learned).toBe(2);
    expect(familyStats.dueNow).toBe(1);
    expect(familyStats.newRemaining).toBe(194);

    // Build family-scoped session containing ONLY Sicilian cards (zero Queen's Gambit cards)
    const allIds = getAllDecisionIds();
    const allBranches = getAllBranches();
    const allBranchDecisions = getAllBranchDecisionIds();
    const allColdStart = getAllColdStartMap();

    const familyScope = resolveScopeNodeIds({
      scope: { kind: 'family', familyId: 'sicilian-defense' },
      allNodeIds: allIds,
      branches: allBranches,
      branchDecisionIds: allBranchDecisions,
    });

    const sicilianSet = new Set(sicilianUniqueIds);
    const qgSet = new Set(QG_ALL_DECISION_IDS);
    expect(familyScope.focusedNodeIds.every((id) => sicilianSet.has(id))).toBe(true);
    expect(familyScope.focusedNodeIds.some((id) => qgSet.has(id))).toBe(false);

    const queue = buildSmartSessionQueue({
      allNodeIds: allIds,
      progress,
      coldStartMap: allColdStart,
      remainingNewToday: 8,
      now,
      scopeNodeIds: familyScope.focusedNodeIds,
      otherNodeIds: familyScope.otherNodeIds,
      interleaveFocused: false,
      trainingFormat: 'single',
      branchDecisionIds: allBranchDecisions,
      scopeBranchIds: familyScope.scopeBranchIds,
    });

    expect(queue.length).toBeGreaterThan(0);
    for (const card of queue) {
      if (card.nodeId) {
        expect(sicilianSet.has(card.nodeId)).toBe(true);
        expect(qgSet.has(card.nodeId)).toBe(false);
      }
      if (card.exerciseType === 'plan_check') {
        expect(familyScope.scopeBranchIds).toContain(card.branchId);
      }
    }
  });
});
