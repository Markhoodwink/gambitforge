import type { ColdStartContext, ProgressMap } from '../types/opening';
import { getDueNodes, getNewNodes } from './progressStore';

export type SessionCardKind = 'due' | 'new' | 'practice';
export type SessionCardPhase = 'teach' | 'test' | 'echo';

export interface SessionCard {
  nodeId: string;
  branchId: string;
  poolShare: number;
  kind: SessionCardKind;
  phase: SessionCardPhase;
  fromEchoBuffer: boolean;
}

export interface PendingEchoItem {
  card: SessionCard;
  cooldown: number;
}

export interface SessionState {
  mainQueue: SessionCard[];
  pendingEchoQueue: PendingEchoItem[];
  currentCard: SessionCard | null;
  lastBranchId: string | null;
  totalInitialCards: number;
  completedCards: number;
  cleanFirstTryCount: number;
  echoGraduatedCount: number;
  totalAttempts: number;
  latenciesMs: number[];
  mistakesByBranch: Record<string, number>;
}

export interface BuildSessionParams {
  allNodeIds: string[];
  progress: ProgressMap;
  coldStartMap: Record<string, ColdStartContext>;
  maxCards?: number;
  now?: Date;
}

function makeCard(
  nodeId: string,
  kind: SessionCardKind,
  coldStartMap: Record<string, ColdStartContext>
): SessionCard {
  const ctx = coldStartMap[nodeId];
  return {
    nodeId,
    branchId: ctx?.branchId ?? 'unknown',
    poolShare: ctx?.poolShare ?? 10,
    kind,
    phase: kind === 'new' ? 'teach' : 'test',
    fromEchoBuffer: false,
  };
}

/**
 * Builds a smart training session (default 12 cards):
 * 1. All currently Due FSRS cards (urgency + branch poolShare)
 * 2. Up to 4 New cards (highest-frequency branches first, earlier moves first)
 * 3. Top up to at least 6 cards with lowest-stability interleaved practice cards
 */
export function buildTrainingSession({
  allNodeIds,
  progress,
  coldStartMap,
  maxCards = 12,
  now = new Date(),
}: BuildSessionParams): SessionCard[] {
  const nowMs = now.getTime();
  const selectedIds = new Set<string>();
  const cards: SessionCard[] = [];

  // 1. Due FSRS cards
  const dueIds = getDueNodes(progress, allNodeIds, now).sort((a, b) => {
    const recA = progress[a];
    const recB = progress[b];
    const overdueA = nowMs - new Date(recA.card.due).getTime();
    const overdueB = nowMs - new Date(recB.card.due).getTime();
    const shareA = coldStartMap[a]?.poolShare ?? 10;
    const shareB = coldStartMap[b]?.poolShare ?? 10;
    if (Math.abs(overdueB - overdueA) > 3600000) {
      return overdueB - overdueA;
    }
    return shareB - shareA;
  });

  for (const id of dueIds) {
    if (cards.length >= maxCards) break;
    selectedIds.add(id);
    cards.push(makeCard(id, 'due', coldStartMap));
  }

  // 2. Up to 4 New cards prioritized by branch frequency & earlier move number
  const newIds = getNewNodes(progress, allNodeIds)
    .filter((id) => !selectedIds.has(id))
    .sort((a, b) => {
      const ctxA = coldStartMap[a];
      const ctxB = coldStartMap[b];
      const shareDiff = (ctxB?.poolShare ?? 0) - (ctxA?.poolShare ?? 0);
      if (shareDiff !== 0) return shareDiff;
      return (ctxA?.moveNumber ?? 99) - (ctxB?.moveNumber ?? 99);
    });

  let newAdded = 0;
  for (const id of newIds) {
    if (newAdded >= 4 || cards.length >= maxCards) break;
    selectedIds.add(id);
    cards.push(makeCard(id, 'new', coldStartMap));
    newAdded += 1;
  }

  // 3. Top up to at least 6 cards with lowest-stability cards
  const minTarget = Math.min(maxCards, Math.max(6, cards.length));
  if (cards.length < minTarget) {
    const practiceIds = allNodeIds
      .filter((id) => !selectedIds.has(id))
      .sort((a, b) => {
        const stabA = progress[a]?.card.stability ?? 0;
        const stabB = progress[b]?.card.stability ?? 0;
        if (stabA !== stabB) return stabA - stabB;
        return (coldStartMap[b]?.poolShare ?? 0) - (coldStartMap[a]?.poolShare ?? 0);
      });

    for (const id of practiceIds) {
      if (cards.length >= minTarget) break;
      selectedIds.add(id);
      cards.push(makeCard(id, 'practice', coldStartMap));
    }
  }

  // Interleave initial queue so adjacent cards avoid sharing the same branch
  return interleaveByBranch(cards);
}

/**
 * Builds a targeted session prioritizing weak nodes while still padding with
 * interleaved practice cards when needed so Zero-Echo cooldowns remain effective.
 */
export function buildWeakSpotSession({
  weakNodeIds,
  allNodeIds,
  progress,
  coldStartMap,
  maxCards = 10,
}: {
  weakNodeIds: string[];
  allNodeIds: string[];
  progress: ProgressMap;
  coldStartMap: Record<string, ColdStartContext>;
  maxCards?: number;
}): SessionCard[] {
  const selectedIds = new Set<string>();
  const cards: SessionCard[] = [];

  for (const id of weakNodeIds) {
    if (cards.length >= maxCards) break;
    if (!coldStartMap[id] || selectedIds.has(id)) continue;
    selectedIds.add(id);
    cards.push(makeCard(id, 'due', coldStartMap));
  }

  const minTarget = Math.min(maxCards, Math.max(4, cards.length));
  if (cards.length < minTarget) {
    const extras = allNodeIds
      .filter((id) => !selectedIds.has(id))
      .sort((a, b) => (progress[a]?.card.stability ?? 0) - (progress[b]?.card.stability ?? 0));
    for (const id of extras) {
      if (cards.length >= minTarget) break;
      selectedIds.add(id);
      cards.push(makeCard(id, 'practice', coldStartMap));
    }
  }

  return interleaveByBranch(cards);
}

function interleaveByBranch(cards: SessionCard[]): SessionCard[] {
  const pool = [...cards];
  const result: SessionCard[] = [];
  let prevBranch: string | null = null;

  while (pool.length > 0) {
    let idx = pool.findIndex((c) => c.branchId !== prevBranch);
    if (idx === -1) idx = 0;
    const [picked] = pool.splice(idx, 1);
    result.push(picked);
    prevBranch = picked.branchId;
  }
  return result;
}

function popNextCard(
  mainQueue: SessionCard[],
  pendingEchoQueue: PendingEchoItem[],
  lastBranchId: string | null
): {
  nextCard: SessionCard | null;
  mainQueue: SessionCard[];
  pendingEchoQueue: PendingEchoItem[];
} {
  const nextMain = [...mainQueue];
  const nextEcho = pendingEchoQueue.map((item) => ({ ...item }));

  // Prefer ready echo cards (cooldown <= 0), ideally from a different branch
  const readyEchoIndices = nextEcho
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.cooldown <= 0);

  if (readyEchoIndices.length > 0) {
    const diffBranch = readyEchoIndices.find(
      ({ item }) => item.card.branchId !== lastBranchId
    );
    const chosen = diffBranch ?? readyEchoIndices[0];
    const [removed] = nextEcho.splice(chosen.idx, 1);
    return {
      nextCard: removed.card,
      mainQueue: nextMain,
      pendingEchoQueue: nextEcho,
    };
  }

  // Otherwise pick from mainQueue, preferring a different branch
  if (nextMain.length > 0) {
    let idx = nextMain.findIndex((c) => c.branchId !== lastBranchId);
    if (idx === -1) idx = 0;
    const [removed] = nextMain.splice(idx, 1);
    return {
      nextCard: removed,
      mainQueue: nextMain,
      pendingEchoQueue: nextEcho,
    };
  }

  // If mainQueue is empty and echo cards remain, pull the lowest-cooldown echo card
  if (nextEcho.length > 0) {
    nextEcho.sort((a, b) => a.cooldown - b.cooldown);
    const removed = nextEcho.shift()!;
    return {
      nextCard: removed.card,
      mainQueue: nextMain,
      pendingEchoQueue: nextEcho,
    };
  }

  return {
    nextCard: null,
    mainQueue: nextMain,
    pendingEchoQueue: nextEcho,
  };
}

export function createSessionState(cards: SessionCard[]): SessionState {
  const { nextCard, mainQueue, pendingEchoQueue } = popNextCard(cards, [], null);
  return {
    mainQueue,
    pendingEchoQueue,
    currentCard: nextCard,
    lastBranchId: null,
    totalInitialCards: cards.length,
    completedCards: 0,
    cleanFirstTryCount: 0,
    echoGraduatedCount: 0,
    totalAttempts: 0,
    latenciesMs: [],
    mistakesByBranch: {},
  };
}

export interface SubmitOutcomeInput {
  passedCleanly: boolean;
  isTeachStep: boolean;
  latencyMs?: number;
}

/**
 * Advances the session after the user completes the current card.
 * Enforces the Zero-Echo invariant:
 * - Newly taught cards or failed cards enter pendingEchoQueue with cooldown >= 3
 *   (or >= 2 if fewer than 3 other cards remain) and NEVER appear immediately next
 *   when any other card is available.
 */
export function submitSessionCardOutcome(
  state: SessionState,
  { passedCleanly, isTeachStep, latencyMs }: SubmitOutcomeInput
): SessionState {
  const current = state.currentCard;
  if (!current) return state;

  // Decrement existing cooldowns after a turn completes
  const decrementedEcho = state.pendingEchoQueue.map((item) => ({
    ...item,
    cooldown: Math.max(0, item.cooldown - 1),
  }));

  const shouldDeferToEcho = isTeachStep || !passedCleanly;
  const remainingOtherCards = state.mainQueue.length + decrementedEcho.length;

  let nextEcho = decrementedEcho;
  let completedCards = state.completedCards;
  let cleanFirstTryCount = state.cleanFirstTryCount;
  let echoGraduatedCount = state.echoGraduatedCount;
  const mistakesByBranch = { ...state.mistakesByBranch };

  if (!passedCleanly && !isTeachStep) {
    mistakesByBranch[current.branchId] =
      (mistakesByBranch[current.branchId] ?? 0) + 1;
  }

  if (shouldDeferToEcho) {
    const cooldown =
      remainingOtherCards >= 3 ? 3 : remainingOtherCards >= 1 ? 2 : 0;
    const echoCard: SessionCard = {
      ...current,
      phase: 'echo',
      fromEchoBuffer: true,
    };
    nextEcho = [...decrementedEcho, { card: echoCard, cooldown }];
  } else {
    completedCards += 1;
    if (!current.fromEchoBuffer) {
      cleanFirstTryCount += 1;
    } else {
      echoGraduatedCount += 1;
    }
  }

  const nextLatencies =
    !isTeachStep && typeof latencyMs === 'number' && latencyMs >= 0
      ? [...state.latenciesMs, latencyMs]
      : state.latenciesMs;

  const popped = popNextCard(state.mainQueue, nextEcho, current.branchId);

  return {
    mainQueue: popped.mainQueue,
    pendingEchoQueue: popped.pendingEchoQueue,
    currentCard: popped.nextCard,
    lastBranchId: current.branchId,
    totalInitialCards: state.totalInitialCards,
    completedCards,
    cleanFirstTryCount,
    echoGraduatedCount,
    totalAttempts: state.totalAttempts + (isTeachStep ? 0 : 1),
    latenciesMs: nextLatencies,
    mistakesByBranch,
  };
}

export interface SessionSummary {
  accuracyPct: number;
  avgLatencyMs: number;
  echoGraduatedCount: number;
  weakestBranchId: string | null;
  completedCards: number;
}

export function getSessionSummary(state: SessionState): SessionSummary {
  const accuracyPct =
    state.totalAttempts > 0
      ? Math.round(
          ((state.totalAttempts -
            Object.values(state.mistakesByBranch).reduce((a, b) => a + b, 0)) /
            state.totalAttempts) *
            100
        )
      : 100;

  const avgLatencyMs =
    state.latenciesMs.length > 0
      ? Math.round(
          state.latenciesMs.reduce((a, b) => a + b, 0) /
            state.latenciesMs.length
        )
      : 0;

  let weakestBranchId: string | null = null;
  let maxMistakes = 0;
  for (const [branchId, count] of Object.entries(state.mistakesByBranch)) {
    if (count > maxMistakes) {
      maxMistakes = count;
      weakestBranchId = branchId;
    }
  }

  return {
    accuracyPct: Math.max(0, Math.min(100, accuracyPct)),
    avgLatencyMs,
    echoGraduatedCount: state.echoGraduatedCount,
    weakestBranchId,
    completedCards: state.completedCards,
  };
}
