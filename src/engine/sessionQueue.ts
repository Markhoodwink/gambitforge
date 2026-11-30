import type {
  ColdStartContext,
  OpeningBranch,
  PlanQuizRecord,
  ProgressMap,
  TrainingFormat,
  TrainingScope,
  UserProfile,
} from '../types/opening';
import { getOpeningFamilyById } from '../data/openingsRegistry';
import { getDateKey, getRemainingNewToday } from './profileStore';
import { getDueNodes, getNewNodes } from './progressStore';

export type SessionCardKind = 'due' | 'new' | 'practice';
export type SessionCardPhase = 'teach' | 'test' | 'echo';
export type ExerciseType =
  | 'single'
  | 'chunk3'
  | 'chunk4'
  | 'chunk5'
  | 'plan_check';

export interface SessionCard {
  nodeId: string;
  branchId: string;
  poolShare: number;
  kind: SessionCardKind;
  phase: SessionCardPhase;
  fromEchoBuffer: boolean;
  exerciseType?: ExerciseType;
  isContextCheck?: boolean;
  chunkNodeIds?: string[];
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
  remainingNewToday?: number;
  maxCards?: number;
  now?: Date;
  scopeNodeIds?: string[];
  otherNodeIds?: string[];
  interleaveFocused?: boolean;
  trainingFormat?: TrainingFormat;
  branchDecisionIds?: Record<string, string[]>;
  scopeBranchIds?: string[];
  planQuizHistory?: Record<string, PlanQuizRecord>;
}

export interface ChunkDrillSpec {
  anchorNodeId: string;
  branchId: string;
  nodeIds: string[];
  moveNumbers: number[];
}

export function resolveScopeNodeIds({
  scope,
  allNodeIds,
  branches,
  branchDecisionIds,
}: {
  scope: TrainingScope;
  allNodeIds: string[];
  branches: OpeningBranch[];
  branchDecisionIds: Record<string, string[]>;
}): {
  focusedNodeIds: string[];
  otherNodeIds: string[];
  scopeBranchIds: string[];
} {
  if (scope.kind === 'all') {
    return {
      focusedNodeIds: allNodeIds,
      otherNodeIds: [],
      scopeBranchIds: branches.map((b) => b.id),
    };
  }

  let targetBranches: OpeningBranch[];
  if (scope.kind === 'family') {
    const family = getOpeningFamilyById(scope.familyId);
    const familyDeckIds = new Set(family?.deckIds ?? []);
    targetBranches = branches.filter((b) => familyDeckIds.has(b.openingId));
  } else if (scope.kind === 'opening') {
    targetBranches = branches.filter((b) => b.openingId === scope.openingId);
  } else if (scope.kind === 'group') {
    targetBranches = branches.filter(
      (b) =>
        b.defenseGroup === scope.group &&
        (!scope.openingId || b.openingId === scope.openingId)
    );
  } else {
    targetBranches = branches.filter((b) => b.id === scope.branchId);
  }

  const scopeBranchIds = targetBranches.map((b) => b.id);
  const focusedSet = new Set<string>();
  const focusedNodeIds: string[] = [];

  for (const b of targetBranches) {
    for (const id of branchDecisionIds[b.id] ?? []) {
      if (!focusedSet.has(id)) {
        focusedSet.add(id);
        focusedNodeIds.push(id);
      }
    }
  }

  const otherNodeIds = allNodeIds.filter((id) => !focusedSet.has(id));
  return { focusedNodeIds, otherNodeIds, scopeBranchIds };
}

export function buildChunkDrill({
  anchorNodeId,
  branchId,
  branchDecisionIds,
  progress,
  coldStartMap,
  requireAllSeen = true,
  targetLength = 3,
}: {
  anchorNodeId: string;
  branchId: string;
  branchDecisionIds: Record<string, string[]>;
  progress: ProgressMap;
  coldStartMap: Record<string, ColdStartContext>;
  requireAllSeen?: boolean;
  targetLength?: 3 | 4 | 5;
}): ChunkDrillSpec | null {
  const seq = branchDecisionIds[branchId] ?? [];
  const idx = seq.indexOf(anchorNodeId);
  if (idx === -1 || seq.length < 3) return null;

  const minLen = 3;
  for (let len = targetLength; len >= minLen; len -= 1) {
    if (seq.length < len) continue;
    const candidateStarts: number[] = [];
    for (let offset = 0; offset < len; offset += 1) {
      candidateStarts.push(idx - offset);
    }
    for (const start of candidateStarts) {
      if (start < 0 || start + len > seq.length) continue;
      const candidateIds = seq.slice(start, start + len);
      const contexts = candidateIds.map((nid) => coldStartMap[nid]);
      if (contexts.some((ctx) => !ctx)) continue;

      if (
        requireAllSeen &&
        candidateIds.some((nid) => (progress[nid]?.attempts ?? 0) === 0)
      ) {
        continue;
      }

      return {
        anchorNodeId,
        branchId,
        nodeIds: candidateIds,
        moveNumbers: contexts.map((ctx) => ctx.moveNumber),
      };
    }
  }

  return null;
}

function makeCard(
  nodeId: string,
  kind: SessionCardKind,
  coldStartMap: Record<string, ColdStartContext>,
  extra?: Partial<SessionCard>
): SessionCard {
  const ctx = coldStartMap[nodeId];
  return {
    nodeId,
    branchId: extra?.branchId ?? ctx?.branchId ?? 'unknown',
    poolShare: ctx?.poolShare ?? 10,
    kind,
    phase: kind === 'new' ? 'teach' : 'test',
    fromEchoBuffer: false,
    exerciseType: 'single',
    ...extra,
  };
}

function applyTrainingFormatAndPlans({
  cards,
  progress,
  coldStartMap,
  trainingFormat,
  branchDecisionIds,
  scopeBranchIds,
  planQuizHistory,
  now = new Date(),
  isDryRun = false,
}: {
  cards: SessionCard[];
  progress: ProgressMap;
  coldStartMap: Record<string, ColdStartContext>;
  trainingFormat: TrainingFormat;
  branchDecisionIds?: Record<string, string[]>;
  scopeBranchIds?: string[];
  planQuizHistory?: Record<string, PlanQuizRecord>;
  now?: Date;
  isDryRun?: boolean;
}): SessionCard[] {
  if (!branchDecisionIds || trainingFormat === 'single') {
    return cards;
  }

  const transformed: SessionCard[] = [];
  const coveredInChunk = new Set<string>();
  const eligibleReviewIndices: number[] = [];

  cards.forEach((card, idx) => {
    if (
      card.phase !== 'teach' &&
      !card.isContextCheck &&
      (card.kind === 'due' || card.kind === 'practice')
    ) {
      eligibleReviewIndices.push(idx);
    }
  });

  const isChunkMode =
    trainingFormat === 'chunks' ||
    trainingFormat === 'chunks_3' ||
    trainingFormat === 'chunks_4' ||
    trainingFormat === 'chunks_5';

  const defaultChunkTargetLength: 3 | 4 | 5 =
    trainingFormat === 'chunks_5'
      ? 5
      : trainingFormat === 'chunks_4'
        ? 4
        : trainingFormat === 'mixed'
          ? 4
          : 3;

  // In mixed mode ~28% (at least 1 when >=2 eligible reviews) become 3- or 4-move chunks; in chunks mode 100% of eligible reviews.
  const wantChunks = new Set<number>();
  if (isChunkMode) {
    for (const idx of eligibleReviewIndices) wantChunks.add(idx);
  } else if (trainingFormat === 'mixed' && eligibleReviewIndices.length >= 2) {
    const targetCount = Math.max(
      1,
      Math.round(eligibleReviewIndices.length * 0.28)
    );
    const step = Math.max(
      1,
      Math.floor(eligibleReviewIndices.length / targetCount)
    );
    for (
      let i = 0;
      i < eligibleReviewIndices.length && wantChunks.size < targetCount;
      i += step
    ) {
      wantChunks.add(eligibleReviewIndices[i]);
    }
  }

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    if (coveredInChunk.has(card.nodeId) && !card.isContextCheck) {
      continue;
    }

    if (wantChunks.has(i)) {
      const candidateBranches = scopeBranchIds?.includes(card.branchId)
        ? [card.branchId, ...scopeBranchIds.filter((b) => b !== card.branchId)]
        : [card.branchId, ...Object.keys(branchDecisionIds)];

      let chunk: ChunkDrillSpec | null = null;
      for (const bId of candidateBranches) {
        chunk = buildChunkDrill({
          anchorNodeId: card.nodeId,
          branchId: bId,
          branchDecisionIds,
          progress,
          coldStartMap,
          requireAllSeen: !isDryRun || (progress[card.nodeId]?.attempts ?? 0) > 0,
          targetLength: defaultChunkTargetLength,
        });
        if (chunk) break;
      }

      if (chunk) {
        chunk.nodeIds.forEach((nid) => coveredInChunk.add(nid));
        const exerciseType: ExerciseType =
          chunk.nodeIds.length === 5
            ? 'chunk5'
            : chunk.nodeIds.length === 4
              ? 'chunk4'
              : 'chunk3';
        transformed.push({
          ...card,
          nodeId: chunk.nodeIds[0],
          branchId: chunk.branchId,
          exerciseType,
          chunkNodeIds: chunk.nodeIds,
        });
        continue;
      }
    }

    transformed.push(card);
  }

  // Insert Plan Check ("Скан плана") respecting per-branch SRS cooldowns, max 1 per 6-card batch
  if (trainingFormat === 'mixed' && cards.length >= 4 && transformed.length >= 2) {
    const nowMs = now.getTime();
    const candidateBranches =
      scopeBranchIds && scopeBranchIds.length > 0
        ? scopeBranchIds
        : Object.keys(branchDecisionIds);

    const eligibleBranches = candidateBranches
      .filter((bId) => {
        const seq = branchDecisionIds[bId] ?? [];
        const learnedMovesCount = seq.filter(
          (nid) => (progress[nid]?.attempts ?? 0) > 0
        ).length;
        if (learnedMovesCount < 3) return false;

        const hist = planQuizHistory?.[bId];
        if (!hist) return true;
        const dueMs = Date.parse(hist.nextDueAt);
        return !Number.isFinite(dueMs) || dueMs <= nowMs;
      })
      .sort((a, b) => {
        const histA = planQuizHistory?.[a];
        const histB = planQuizHistory?.[b];
        const dueA = histA ? Date.parse(histA.nextDueAt) : 0;
        const dueB = histB ? Date.parse(histB.nextDueAt) : 0;
        return dueA - dueB;
      });

    if (eligibleBranches.length > 0) {
      const maxPlans = Math.min(
        eligibleBranches.length,
        Math.max(1, Math.floor(transformed.length / 6))
      );
      const withPlans: SessionCard[] = [];
      let planPickIdx = 0;
      for (let i = 0; i < transformed.length; i += 1) {
        withPlans.push(transformed[i]);
        if (
          planPickIdx < maxPlans &&
          (i === 4 || (i > 4 && (i - 4) % 6 === 0))
        ) {
          const branchId = eligibleBranches[planPickIdx];
          planPickIdx += 1;
          withPlans.push({
            nodeId: `plan:${branchId}`,
            branchId,
            poolShare: 15,
            kind: 'practice',
            phase: 'test',
            fromEchoBuffer: false,
            exerciseType: 'plan_check',
          });
        }
      }
      if (planPickIdx === 0) {
        const branchId = eligibleBranches[0];
        withPlans.push({
          nodeId: `plan:${branchId}`,
          branchId,
          poolShare: 15,
          kind: 'practice',
          phase: 'test',
          fromEchoBuffer: false,
          exerciseType: 'plan_check',
        });
      }
      return withPlans;
    }
  }

  return transformed;
}

/**
 * Strict Scientific FSRS Session Builder:
 * 1. Only cards with dueAt <= now (dueNow) inside active scope
 * 2. Up to min(4, remainingNewToday) unseen new cards (Tier 1 -> Tier 2 -> Tier 3, then share)
 * 3. Optional 80/20 interleaving with due cards from other branches ("Проверка контекста")
 * NEVER pads with locked future cards (dueAt > now).
 */
export function buildSmartSessionQueue({
  allNodeIds,
  progress,
  coldStartMap,
  remainingNewToday = 8,
  maxCards = 12,
  now = new Date(),
  scopeNodeIds,
  otherNodeIds = [],
  interleaveFocused = true,
  trainingFormat = 'single',
  branchDecisionIds,
  scopeBranchIds,
  planQuizHistory,
}: BuildSessionParams): SessionCard[] {
  const nowMs = now.getTime();
  const focusPool = scopeNodeIds ?? allNodeIds;
  const isFocused = Boolean(scopeNodeIds && otherNodeIds.length > 0);
  const selectedIds = new Set<string>();
  const focusedCards: SessionCard[] = [];

  // 1. Due Now FSRS cards (dueAt <= now) within scope
  const dueIds = getDueNodes(progress, focusPool, now).sort((a, b) => {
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

  const dueReserve =
    isFocused && interleaveFocused ? Math.max(1, Math.round(maxCards * 0.8)) : maxCards;

  for (const id of dueIds) {
    if (focusedCards.length >= dueReserve) break;
    selectedIds.add(id);
    const branchId =
      scopeBranchIds?.length === 1 ? scopeBranchIds[0] : coldStartMap[id]?.branchId;
    focusedCards.push(makeCard(id, 'due', coldStartMap, { branchId }));
  }

  // 2. Up to min(4, remainingNewToday) New cards prioritized by Tier -> Share -> MoveNumber
  const newCap = Math.max(0, Math.min(4, remainingNewToday));
  if (newCap > 0 && focusedCards.length < dueReserve) {
    const newIds = getNewNodes(progress, focusPool)
      .filter((id) => !selectedIds.has(id))
      .sort((a, b) => {
        const ctxA = coldStartMap[a];
        const ctxB = coldStartMap[b];
        const tierDiff = (ctxA?.tier ?? 2) - (ctxB?.tier ?? 2);
        if (tierDiff !== 0) return tierDiff;
        const shareDiff = (ctxB?.poolShare ?? 0) - (ctxA?.poolShare ?? 0);
        if (shareDiff !== 0) return shareDiff;
        return (ctxA?.moveNumber ?? 99) - (ctxB?.moveNumber ?? 99);
      });

    let newAdded = 0;
    for (const id of newIds) {
      if (newAdded >= newCap || focusedCards.length >= dueReserve) break;
      selectedIds.add(id);
      const branchId =
        scopeBranchIds?.length === 1 ? scopeBranchIds[0] : coldStartMap[id]?.branchId;
      focusedCards.push(makeCard(id, 'new', coldStartMap, { branchId }));
      newAdded += 1;
    }
  }

  if (focusedCards.length === 0) {
    return [];
  }

  const combined: SessionCard[] = [...focusedCards];

  // 3. 80/20 Context Check injection (strictly dueAt <= now from other learned branches)
  if (isFocused && interleaveFocused && otherNodeIds.length > 0) {
    const desiredContext = Math.max(1, Math.round(focusedCards.length * 0.25));
    const maxContextAllowed = Math.max(
      1,
      Math.min(desiredContext, maxCards - focusedCards.length)
    );
    const otherDueIds = getDueNodes(progress, otherNodeIds, now).sort((a, b) => {
      const shareA = coldStartMap[a]?.poolShare ?? 10;
      const shareB = coldStartMap[b]?.poolShare ?? 10;
      return shareB - shareA;
    });

    let addedCtx = 0;
    for (const id of otherDueIds) {
      if (addedCtx >= maxContextAllowed) break;
      if (selectedIds.has(id)) continue;
      selectedIds.add(id);
      combined.push(
        makeCard(id, 'due', coldStartMap, { isContextCheck: true })
      );
      addedCtx += 1;
    }
  }

  const interleaved = interleaveByBranch(combined);
  return applyTrainingFormatAndPlans({
    cards: interleaved,
    progress,
    coldStartMap,
    trainingFormat,
    branchDecisionIds,
    scopeBranchIds,
    planQuizHistory,
    now,
    isDryRun: false,
  });
}

export const buildTrainingSession = buildSmartSessionQueue;

/**
 * Dry-Run Custom Study ("Внеплановая разминка без сдвига FSRS"):
 * Draws up to 10 cards in scope (learned first, or all branch nodes in focused branch dry-run)
 * without ever mutating FSRS intervals. Supports 80/20 interleaving when focused.
 */
export function buildCramDryRunSession({
  allNodeIds,
  progress,
  coldStartMap,
  maxCards = 10,
  scopeNodeIds,
  otherNodeIds = [],
  interleaveFocused = true,
  trainingFormat = 'single',
  branchDecisionIds,
  scopeBranchIds,
  allowUnseenInFocused = false,
}: {
  allNodeIds: string[];
  progress: ProgressMap;
  coldStartMap: Record<string, ColdStartContext>;
  maxCards?: number;
  scopeNodeIds?: string[];
  otherNodeIds?: string[];
  interleaveFocused?: boolean;
  trainingFormat?: TrainingFormat;
  branchDecisionIds?: Record<string, string[]>;
  scopeBranchIds?: string[];
  allowUnseenInFocused?: boolean;
}): SessionCard[] {
  const pool = scopeNodeIds ?? allNodeIds;
  const isFocused = Boolean(scopeNodeIds && otherNodeIds.length > 0);
  const learnedInPool = pool
    .filter((id) => (progress[id]?.attempts ?? 0) > 0)
    .sort((a, b) => {
      const recA = progress[a];
      const recB = progress[b];
      const stabDiff = (recA?.card.stability ?? 0) - (recB?.card.stability ?? 0);
      if (Math.abs(stabDiff) > 0.1) return stabDiff;
      return (recB?.lapses ?? 0) - (recA?.lapses ?? 0);
    });

  let pickedIds = learnedInPool;
  if (pickedIds.length === 0 && allowUnseenInFocused && scopeNodeIds) {
    pickedIds = [...scopeNodeIds];
  }

  const focusedLimit =
    isFocused && interleaveFocused
      ? Math.max(1, Math.round(maxCards * 0.8))
      : maxCards;

  const selectedIds = new Set<string>();
  const focusedCards: SessionCard[] = [];
  for (const id of pickedIds.slice(0, focusedLimit)) {
    selectedIds.add(id);
    const branchId =
      scopeBranchIds?.length === 1 ? scopeBranchIds[0] : coldStartMap[id]?.branchId;
    focusedCards.push(makeCard(id, 'practice', coldStartMap, { branchId }));
  }

  const combined = [...focusedCards];

  if (isFocused && interleaveFocused && otherNodeIds.length > 0 && focusedCards.length > 0) {
    const desiredContext = Math.max(1, Math.round(focusedCards.length * 0.25));
    const otherLearned = otherNodeIds
      .filter((id) => (progress[id]?.attempts ?? 0) > 0 && !selectedIds.has(id))
      .sort(
        (a, b) =>
          (progress[a]?.card.stability ?? 0) - (progress[b]?.card.stability ?? 0)
      );

    for (const id of otherLearned.slice(0, desiredContext)) {
      selectedIds.add(id);
      combined.push(
        makeCard(id, 'practice', coldStartMap, { isContextCheck: true })
      );
    }
  }

  const interleaved = interleaveByBranch(combined);
  return applyTrainingFormatAndPlans({
    cards: interleaved,
    progress,
    coldStartMap,
    trainingFormat,
    branchDecisionIds,
    scopeBranchIds,
    isDryRun: true,
  });
}

/**
 * Pulls intraday cards that are within 15 minutes of unlocking when the user
 * explicitly chooses "Проверить чуть раньше".
 */
export function buildEarlyCheckSession({
  allNodeIds,
  progress,
  coldStartMap,
  withinMinutes = 15,
  now = new Date(),
}: {
  allNodeIds: string[];
  progress: ProgressMap;
  coldStartMap: Record<string, ColdStartContext>;
  withinMinutes?: number;
  now?: Date;
}): SessionCard[] {
  const limitMs = now.getTime() + withinMinutes * 60000;
  const ids = allNodeIds
    .filter((id) => {
      const rec = progress[id];
      if (!rec || rec.attempts === 0) return false;
      return new Date(rec.card.due).getTime() <= limitMs;
    })
    .sort(
      (a, b) =>
        new Date(progress[a].card.due).getTime() -
        new Date(progress[b].card.due).getTime()
    )
    .slice(0, 6);

  return interleaveByBranch(ids.map((id) => makeCard(id, 'due', coldStartMap)));
}

export interface ForecastDay {
  dateKey: string;
  label: string;
  count: number;
}

export interface ScheduleSummary {
  dueNowCount: number;
  intradaySoonCount: number;
  nextDueAt: string | null;
  nextDueBatchCount: number;
  lockedCount: number;
  remainingNewToday: number;
  totalUnseenNew: number;
  forecast7Days: ForecastDay[];
}

const RU_WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Formats a future/today FSRS due timestamp using the exact same local calendar-day
 * boundary as `forecast7Days` so chart buckets and list labels never contradict.
 */
export function formatScheduleDayLabel(
  dueAt: string | Date,
  now: Date = new Date()
): string {
  const dueDate = dueAt instanceof Date ? dueAt : new Date(dueAt);
  const startToday = startOfLocalDay(now).getTime();
  const startDue = startOfLocalDay(dueDate).getTime();
  const dayDiff = Math.round((startDue - startToday) / 86_400_000);

  if (dayDiff <= 0) {
    const msLeft = dueDate.getTime() - now.getTime();
    if (msLeft <= 0) return 'сейчас';
    const totalMin = Math.max(1, Math.round(msLeft / 60000));
    const hrs = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    return hrs > 0 ? `сегодня · ${hrs}ч ${mins}м` : `сегодня · ${mins}м`;
  }
  if (dayDiff === 1) return 'завтра';
  const weekday = RU_WEEKDAYS[dueDate.getDay()];
  return `${weekday} · ${dayDiff} дн.`;
}

export function getScheduleSummary(
  progress: ProgressMap,
  allNodeIds: string[],
  profile: UserProfile,
  now: Date = new Date()
): ScheduleSummary {
  const nowMs = now.getTime();
  const soonMs = nowMs + 60 * 60 * 1000;

  let dueNowCount = 0;
  let intradaySoonCount = 0;
  let lockedCount = 0;
  let totalUnseenNew = 0;
  let earliestFutureMs: number | null = null;
  const futureDueMsList: number[] = [];

  // Build 7-day buckets starting today
  const forecast7Days: ForecastDay[] = [];
  const dayCountByKey = new Map<string, number>();

  for (let offset = 0; offset < 7; offset += 1) {
    const d = new Date(now);
    d.setDate(now.getDate() + offset);
    const dateKey = getDateKey(d);
    const label =
      offset === 0
        ? 'Сегодня'
        : offset === 1
          ? 'Завтра'
          : RU_WEEKDAYS[d.getDay()];
    forecast7Days.push({ dateKey, label, count: 0 });
    dayCountByKey.set(dateKey, 0);
  }

  const todayKey = getDateKey(now);

  for (const id of allNodeIds) {
    const rec = progress[id];
    if (!rec || rec.attempts === 0) {
      totalUnseenNew += 1;
      continue;
    }

    const dueMs = new Date(rec.card.due).getTime();
    if (dueMs <= nowMs) {
      dueNowCount += 1;
      dayCountByKey.set(todayKey, (dayCountByKey.get(todayKey) ?? 0) + 1);
    } else {
      lockedCount += 1;
      futureDueMsList.push(dueMs);
      if (dueMs <= soonMs) {
        intradaySoonCount += 1;
      }
      if (earliestFutureMs === null || dueMs < earliestFutureMs) {
        earliestFutureMs = dueMs;
      }

      const dueDateKey = getDateKey(new Date(dueMs));
      if (dayCountByKey.has(dueDateKey)) {
        dayCountByKey.set(dueDateKey, (dayCountByKey.get(dueDateKey) ?? 0) + 1);
      }
    }
  }

  for (const day of forecast7Days) {
    day.count = dayCountByKey.get(day.dateKey) ?? 0;
  }

  let nextDueBatchCount = 0;
  if (earliestFutureMs !== null) {
    const batchWindowEnd = earliestFutureMs + 2 * 60 * 60 * 1000;
    nextDueBatchCount = futureDueMsList.filter(
      (ms) => ms <= batchWindowEnd
    ).length;
  }

  const remainingNewToday = Math.min(
    totalUnseenNew,
    getRemainingNewToday(profile, now)
  );

  return {
    dueNowCount,
    intradaySoonCount,
    nextDueAt:
      earliestFutureMs !== null
        ? new Date(earliestFutureMs).toISOString()
        : null,
    nextDueBatchCount,
    lockedCount,
    remainingNewToday,
    totalUnseenNew,
    forecast7Days,
  };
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
      .sort(
        (a, b) =>
          (progress[a]?.card.stability ?? 0) -
          (progress[b]?.card.stability ?? 0)
      );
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

export function submitSessionCardOutcome(
  state: SessionState,
  { passedCleanly, isTeachStep, latencyMs }: SubmitOutcomeInput
): SessionState {
  const current = state.currentCard;
  if (!current) return state;

  const decrementedEcho = state.pendingEchoQueue.map((item) => ({
    ...item,
    cooldown: Math.max(0, item.cooldown - 1),
  }));

  const isPlanCheck = current.exerciseType === 'plan_check';
  const shouldDeferToEcho = !isPlanCheck && (isTeachStep || !passedCleanly);
  const remainingOtherCards = state.mainQueue.length + decrementedEcho.length;

  let nextEcho = decrementedEcho;
  let completedCards = state.completedCards;
  let cleanFirstTryCount = state.cleanFirstTryCount;
  let echoGraduatedCount = state.echoGraduatedCount;
  const mistakesByBranch = { ...state.mistakesByBranch };

  if (!passedCleanly && !isTeachStep && !isPlanCheck) {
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
    !isTeachStep && !isPlanCheck && typeof latencyMs === 'number' && latencyMs >= 0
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
    totalAttempts: state.totalAttempts + (isTeachStep || isPlanCheck ? 0 : 1),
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
