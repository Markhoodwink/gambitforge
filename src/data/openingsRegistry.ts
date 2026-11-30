import { MIDDLEGAME_PLANS } from './middlegamePlans';
import {
  QG_ALL_DECISION_IDS,
  QG_BRANCH_DECISION_IDS,
  QG_BRANCHES,
  QG_COLD_START_MAP,
  QG_NODES,
  QG_ROOT_FEN,
  QG_ROOT_ID,
} from './queensGambitRepertoire';
import { SICILIAN_ANTI_DECK } from './sicilianAntiRepertoire';
import { SICILIAN_DRAGON_DECK } from './sicilianDragonRepertoire';
import { SICILIAN_ACCELERATED_DRAGON_DECK } from './sicilianAcceleratedDragonRepertoire';
import { SICILIAN_NAJDORF_DECK } from './sicilianNajdorfRepertoire';
import { SICILIAN_TAIMANOV_DECK } from './sicilianTaimanovRepertoire';
import { normalizeFen } from '../engine/openingGraph';
import { getRemainingNewToday } from '../engine/profileStore';
import { getDueNodes, getNewNodes } from '../engine/progressStore';
import type {
  ColdStartContext,
  MiddlegamePlan,
  OpeningBranch,
  OpeningDeck,
  OpeningFamily,
  OpeningFamilyId,
  OpeningFilterValue,
  OpeningId,
  OpeningNode,
  ProgressMap,
  UserProfile,
} from '../types/opening';

export const QUEENS_GAMBIT_DECK: OpeningDeck = {
  id: 'queens-gambit',
  familyId: 'queens-gambit',
  title: 'Ферзевый гамбит',
  shortTitle: 'Ферзевый гамбит',
  subtitle: '1. d4 d5 2. c4',
  playerColor: 'white',
  ecoRange: 'D06–D46',
  description:
    'Классический репертуар за белых до 10-го хода: Отказанный (2...e6), Славянская (2...c6), Принятый (2...dxc4), Маршалл, Альбин, Тарраш, Чигорин, Балтийская и Австрийская защиты.',
  rootId: QG_ROOT_ID,
  rootFen: QG_ROOT_FEN,
  rootMovesSan: ['d4', 'd5', 'c4'],
  defenseGroups: [
    { id: 'e6', label: 'Отказанный (2... e6 · 4 ветки)', moveHint: '2... e6' },
    { id: 'c6', label: 'Славянская (2... c6 · 3 ветки)', moveHint: '2... c6' },
    { id: 'dxc4', label: 'Принятый (2... dxc4 · 2 ветки)', moveHint: '2... dxc4' },
    { id: 'other', label: 'Редкие и гамбиты (5 веток)' },
  ],
  branches: QG_BRANCHES,
  graph: QG_NODES,
  coldStartMap: QG_COLD_START_MAP,
  allDecisionIds: QG_ALL_DECISION_IDS,
  branchDecisionIds: QG_BRANCH_DECISION_IDS,
  middlegamePlans: MIDDLEGAME_PLANS,
};

export const OPENINGS_REGISTRY: OpeningDeck[] = [
  QUEENS_GAMBIT_DECK,
  SICILIAN_ANTI_DECK,
  SICILIAN_NAJDORF_DECK,
  SICILIAN_DRAGON_DECK,
  SICILIAN_ACCELERATED_DRAGON_DECK,
  SICILIAN_TAIMANOV_DECK,
];

export const OPENING_FAMILIES: OpeningFamily[] = [
  {
    id: 'queens-gambit',
    title: 'Ферзевый гамбит',
    shortTitle: 'Ферзевый гамбит',
    playerColor: 'white',
    rootHint: '1. d4 d5 2. c4',
    deckIds: ['queens-gambit'],
  },
  {
    id: 'sicilian-defense',
    title: 'Сицилианская защита',
    shortTitle: 'Сицилианская',
    playerColor: 'black',
    rootHint: '1. e4 c5',
    deckIds: [
      'sicilian-anti',
      'sicilian-najdorf',
      'sicilian-dragon',
      'sicilian-accelerated-dragon',
      'sicilian-taimanov',
    ],
  },
];

export function getOpeningFamilyById(
  familyId: OpeningFamilyId
): OpeningFamily | undefined {
  return OPENING_FAMILIES.find((family) => family.id === familyId);
}

export function resolveFilterOpeningIds(
  filter: OpeningFilterValue
): OpeningId[] | undefined {
  if (filter.kind === 'all') return undefined;
  if (filter.kind === 'family') {
    return getOpeningFamilyById(filter.familyId)?.deckIds;
  }
  return [filter.openingId];
}

export function getFamilyForDeck(
  openingId: OpeningId
): OpeningFamily | undefined {
  return OPENING_FAMILIES.find((family) => family.deckIds.includes(openingId));
}

export function getDecksInFamily(
  familyId: OpeningFamilyId,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningDeck[] {
  const family = getOpeningFamilyById(familyId);
  if (!family) return [];
  const orderMap = new Map(family.deckIds.map((id, idx) => [id, idx]));
  return registry
    .filter((deck) => orderMap.has(deck.id))
    .sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
}

export function getOpeningById(id: OpeningId): OpeningDeck | undefined {
  return OPENINGS_REGISTRY.find((deck) => deck.id === id);
}

export function getEnabledOpenings(
  enabledIds?: OpeningId[],
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningDeck[] {
  if (!enabledIds || enabledIds.length === 0) return registry;
  const set = new Set(enabledIds);
  const filtered = registry.filter((deck) => set.has(deck.id));
  return filtered.length > 0 ? filtered : registry;
}

export function getAllBranches(
  openingIds?: OpeningId[],
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningBranch[] {
  return getEnabledOpenings(openingIds, registry).flatMap((d) => d.branches);
}

export function getAllNodes(
  openingIds?: OpeningId[],
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): Record<string, OpeningNode> {
  const merged: Record<string, OpeningNode> = {};
  for (const deck of getEnabledOpenings(openingIds, registry)) {
    Object.assign(merged, deck.graph);
  }
  return merged;
}

export function getAllDecisionIds(
  openingIds?: OpeningId[],
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const deck of getEnabledOpenings(openingIds, registry)) {
    for (const id of deck.allDecisionIds) {
      if (!seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
  }
  return result;
}

export function getAllColdStartMap(
  openingIds?: OpeningId[],
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): Record<string, ColdStartContext> {
  const merged: Record<string, ColdStartContext> = {};
  for (const deck of getEnabledOpenings(openingIds, registry)) {
    Object.assign(merged, deck.coldStartMap);
  }
  return merged;
}

export function getAllBranchDecisionIds(
  openingIds?: OpeningId[],
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): Record<string, string[]> {
  const merged: Record<string, string[]> = {};
  for (const deck of getEnabledOpenings(openingIds, registry)) {
    Object.assign(merged, deck.branchDecisionIds);
  }
  return merged;
}

export function getNodeInDeck(
  deck: OpeningDeck,
  nodeId: string
): OpeningNode | undefined {
  return deck.graph[nodeId];
}

export function getNodeById(
  nodeId: string,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningNode | undefined {
  for (const deck of registry) {
    if (deck.graph[nodeId]) return deck.graph[nodeId];
  }
  return undefined;
}

export function getBranchById(
  branchId: string,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningBranch | undefined {
  for (const deck of registry) {
    const found = deck.branches.find((b) => b.id === branchId);
    if (found) return found;
  }
  return undefined;
}

export function getDeckForNode(
  nodeId: string,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningDeck | undefined {
  return registry.find((deck) => Boolean(deck.graph[nodeId]));
}

export function getDeckForBranch(
  branchId: string,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningDeck | undefined {
  return registry.find((deck) =>
    deck.branches.some((b) => b.id === branchId)
  );
}

export function getColdStartEntry(
  nodeId: string,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): ColdStartContext | undefined {
  for (const deck of registry) {
    if (deck.coldStartMap[nodeId]) return deck.coldStartMap[nodeId];
  }
  return undefined;
}

export function getMiddlegamePlan(
  branchId: string,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): MiddlegamePlan | undefined {
  for (const deck of registry) {
    if (deck.middlegamePlans[branchId]) return deck.middlegamePlans[branchId];
  }
  return undefined;
}

export interface OpeningMasteryStats {
  openingId: OpeningId;
  learned: number;
  mastered: number;
  dueNow: number;
  newRemaining: number;
  total: number;
}

export function getOpeningMasteryStats(
  openingId: OpeningId,
  progressMap: ProgressMap,
  now: Date = new Date(),
  profile?: UserProfile,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): OpeningMasteryStats {
  const deck = registry.find((d) => d.id === openingId);
  if (!deck) {
    return {
      openingId,
      learned: 0,
      mastered: 0,
      dueNow: 0,
      newRemaining: 0,
      total: 0,
    };
  }

  const ids = deck.allDecisionIds;
  const dueNow = getDueNodes(progressMap, ids, now).length;
  const unseenCount = getNewNodes(progressMap, ids).length;
  let mastered = 0;

  for (const id of ids) {
    if (progressMap[id]?.status === 'mastered') {
      mastered += 1;
    }
  }

  const newRemaining = profile
    ? Math.min(unseenCount, getRemainingNewToday(profile, now))
    : unseenCount;

  return {
    openingId,
    learned: ids.length - unseenCount,
    mastered,
    dueNow,
    newRemaining,
    total: ids.length,
  };
}

export interface FamilyMasteryStats {
  familyId: OpeningFamilyId;
  learned: number;
  mastered: number;
  dueNow: number;
  newRemaining: number;
  total: number;
}

export function getFamilyMasteryStats(
  familyId: OpeningFamilyId,
  progressMap: ProgressMap,
  now: Date = new Date(),
  profile?: UserProfile,
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): FamilyMasteryStats {
  const decks = getDecksInFamily(familyId, registry);
  if (decks.length === 0) {
    return {
      familyId,
      learned: 0,
      mastered: 0,
      dueNow: 0,
      newRemaining: 0,
      total: 0,
    };
  }

  const ids = getAllDecisionIds(
    decks.map((d) => d.id),
    registry
  );
  const dueNow = getDueNodes(progressMap, ids, now).length;
  const unseenCount = getNewNodes(progressMap, ids).length;
  let mastered = 0;

  for (const id of ids) {
    if (progressMap[id]?.status === 'mastered') {
      mastered += 1;
    }
  }

  const newRemaining = profile
    ? Math.min(unseenCount, getRemainingNewToday(profile, now))
    : unseenCount;

  return {
    familyId,
    learned: ids.length - unseenCount,
    mastered,
    dueNow,
    newRemaining,
    total: ids.length,
  };
}

export function isSharedFenAcrossEnabledDecks(
  fen: string,
  enabledOpeningIds?: OpeningId[],
  registry: OpeningDeck[] = OPENINGS_REGISTRY
): boolean {
  if (!fen) return false;
  const normalized = normalizeFen(fen);
  const enabled = getEnabledOpenings(enabledOpeningIds, registry);
  let count = 0;
  for (const deck of enabled) {
    if (deck.graph[normalized]) {
      count += 1;
      if (count >= 2) return true;
    }
  }
  return false;
}
