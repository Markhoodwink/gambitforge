import {
  createEmptyCard,
  fsrs,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import type {
  FsrsStatus,
  NodeProgressRecord,
  ProgressMap,
  SerializedFsrsCard,
} from '../types/opening';

const STORAGE_KEY = 'gambitforge_qg_v2';
const scheduler = fsrs({
  enable_short_term: false,
  request_retention: 0.9,
  enable_fuzz: true,
});

/**
 * Enforces a clean sleep-consolidation floor for graduating passes:
 * at least next local calendar day at 04:00 AND at least 16 hours ahead.
 */
export function enforceNextDayFloor(dueDate: Date, now: Date = new Date()): Date {
  const nextMorning = new Date(now);
  nextMorning.setHours(4, 0, 0, 0);
  nextMorning.setDate(nextMorning.getDate() + 1);

  const minHoursMs = now.getTime() + 16 * 3600_000;
  const floorMs = Math.max(nextMorning.getTime(), minHoursMs);
  return dueDate.getTime() >= floorMs ? dueDate : new Date(floorMs);
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function serializeCard(card: Card): SerializedFsrsCard {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    learning_steps: card.learning_steps,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : undefined,
  };
}

export function deserializeCard(serialized: SerializedFsrsCard): Card {
  return {
    due: new Date(serialized.due),
    stability: serialized.stability,
    difficulty: serialized.difficulty,
    scheduled_days: serialized.scheduled_days,
    reps: serialized.reps,
    lapses: serialized.lapses,
    learning_steps: serialized.learning_steps,
    state: serialized.state as State,
    last_review: serialized.last_review
      ? new Date(serialized.last_review)
      : undefined,
  };
}

export function deriveFsrsStatus(card: Card, attempts = card.reps): FsrsStatus {
  if (card.reps === 0 && attempts === 0) return 'new';
  if (card.stability >= 7) return 'mastered';
  if (card.state === State.Review) return 'review';
  return 'learning';
}

export function getCardRetrievability(
  record: NodeProgressRecord | undefined,
  now: Date = new Date()
): number {
  if (!record || record.attempts === 0) return 0;
  if (record.card.reps === 0) return 0.5;
  const lastMs = record.card.last_review
    ? new Date(record.card.last_review).getTime()
    : record.lastReviewedAt
      ? new Date(record.lastReviewedAt).getTime()
      : now.getTime();
  const elapsedDays = Math.max(0, (now.getTime() - lastMs) / 86_400_000);
  const stability = Math.max(0.05, record.card.stability);
  const r = Math.pow(1 + (19 / 81) * (elapsedDays / stability), -0.5);
  return Math.max(0, Math.min(1, r));
}

export function getAverageRetrievabilityPct(
  progress: ProgressMap,
  nodeIds: string[],
  now: Date = new Date()
): number {
  let sum = 0;
  let count = 0;
  for (const id of nodeIds) {
    const rec = progress[id];
    if (!rec || rec.attempts === 0) continue;
    sum += getCardRetrievability(rec, now);
    count += 1;
  }
  if (count === 0) return 0;
  return Math.round((sum / count) * 100);
}

/**
 * Immediately moves a newly demonstrated card out of `'new'` into `'learning'`
 * (due now) so tab switches or restarts never show the same teach tutorial again.
 */
export function markNodeAsTaught(
  current: ProgressMap,
  nodeId: string,
  now: Date = new Date()
): ProgressMap {
  const existing = current[nodeId];
  if (existing && existing.attempts > 0) {
    return current;
  }

  const card = createEmptyCard(now);
  const record: NodeProgressRecord = {
    nodeId,
    card: serializeCard(card),
    attempts: 1,
    lapses: 0,
    avgLatencyMs: 0,
    lastReviewedAt: now.toISOString(),
    status: 'learning',
  };

  const nextProgress: ProgressMap = {
    ...current,
    [nodeId]: record,
  };
  saveProgress(nextProgress);
  return nextProgress;
}

export function createInitialRecord(
  nodeId: string,
  now: Date = new Date()
): NodeProgressRecord {
  const emptyCard = createEmptyCard(now);
  return {
    nodeId,
    card: serializeCard(emptyCard),
    attempts: 0,
    lapses: 0,
    avgLatencyMs: 0,
    lastReviewedAt: null,
    status: 'new',
  };
}

export function loadProgress(): ProgressMap {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as ProgressMap;
  } catch {
    return {};
  }
}

export function saveProgress(progress: ProgressMap): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore quota/storage errors
  }
}

export function clearProgress(): ProgressMap {
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return {};
}

export interface GradeResult {
  nextProgress: ProgressMap;
  record: NodeProgressRecord;
  dueIso: string;
}

export function gradeNodeWithFsrs(
  current: ProgressMap,
  nodeId: string,
  rating: Grade,
  latencyMs: number | null,
  now: Date = new Date()
): GradeResult {
  const existing = current[nodeId] ?? createInitialRecord(nodeId, now);
  const currentCard = deserializeCard(existing.card);
  const result = scheduler.next(currentCard, now, rating);
  const updatedCard = {
    ...result.card,
    due:
      rating === Rating.Again
        ? new Date(now)
        : enforceNextDayFloor(result.card.due, now),
  };

  const nextAttempts = existing.attempts + 1;
  const nextLapses = existing.lapses + (rating === Rating.Again ? 1 : 0);
  const validLatency = latencyMs !== null && latencyMs >= 0 ? latencyMs : null;
  const nextAvgLatency =
    validLatency === null
      ? existing.avgLatencyMs
      : existing.attempts === 0 || existing.avgLatencyMs === 0
        ? validLatency
        : Math.round(
            (existing.avgLatencyMs * existing.attempts + validLatency) /
              nextAttempts
          );

  const record: NodeProgressRecord = {
    nodeId,
    card: serializeCard(updatedCard),
    attempts: nextAttempts,
    lapses: nextLapses,
    avgLatencyMs: nextAvgLatency,
    lastReviewedAt: now.toISOString(),
    status: deriveFsrsStatus(updatedCard, nextAttempts),
  };

  const nextProgress: ProgressMap = {
    ...current,
    [nodeId]: record,
  };
  saveProgress(nextProgress);

  return {
    nextProgress,
    record,
    dueIso: record.card.due,
  };
}

export function recordExploreOutcome(
  current: ProgressMap,
  nodeId: string,
  outcome: 'success' | 'mistake',
  latencyMs: number | null = null
): ProgressMap {
  const rating: Grade = outcome === 'success' ? Rating.Good : Rating.Again;
  return gradeNodeWithFsrs(current, nodeId, rating, latencyMs).nextProgress;
}

export function getDueNodes(
  progress: ProgressMap,
  allNodeIds: string[],
  now: Date = new Date()
): string[] {
  const nowMs = now.getTime();
  return allNodeIds.filter((id) => {
    const rec = progress[id];
    if (!rec || rec.attempts === 0) return false;
    return new Date(rec.card.due).getTime() <= nowMs;
  });
}

export function getNewNodes(
  progress: ProgressMap,
  allNodeIds: string[]
): string[] {
  return allNodeIds.filter((id) => {
    const rec = progress[id];
    return !rec || rec.attempts === 0;
  });
}

export interface MasteryStats {
  total: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  masteredCount: number;
  dueCount: number;
  learnedCount: number;
}

export function getMasteryStats(
  progress: ProgressMap,
  allNodeIds: string[],
  now: Date = new Date()
): MasteryStats {
  let newCount = 0;
  let learningCount = 0;
  let reviewCount = 0;
  let masteredCount = 0;
  const dueCount = getDueNodes(progress, allNodeIds, now).length;

  for (const id of allNodeIds) {
    const rec = progress[id];
    if (!rec || rec.attempts === 0) {
      newCount += 1;
      continue;
    }
    if (rec.status === 'mastered') masteredCount += 1;
    else if (rec.status === 'review') reviewCount += 1;
    else learningCount += 1;
  }

  return {
    total: allNodeIds.length,
    newCount,
    learningCount,
    reviewCount,
    masteredCount,
    dueCount,
    learnedCount: allNodeIds.length - newCount,
  };
}
