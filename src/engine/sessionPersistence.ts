import type { TrainingFormat, TrainingScope } from '../types/opening';
import type {
  PendingEchoItem,
  SessionCard,
  SessionState,
} from './sessionQueue';

const ACTIVE_SESSION_STORAGE_KEY = 'gambitforge_active_session_v1';

export type TrainingSessionMode = 'scientific' | 'cram_dry_run';

export interface PersistedSessionSnapshot {
  accountKey: string;
  dateKey: string;
  scopeKey: string;
  formatMode: TrainingFormat;
  sessionMode: TrainingSessionMode;
  queue: SessionCard[];
  currentIndex: number;
  pendingEchoQueue: PendingEchoItem[];
  taughtNodeIds: string[];
  completedCount: number;
  graduatedEchoCount: number;
  correctCount: number;
  totalAttempts: number;
  totalInitialCards: number;
  cleanFirstTryCount: number;
  totalLatencyMs: number;
  latenciesMs: number[];
  mistakesByBranch: Record<string, number>;
  lastBranchId: string | null;
  activeChunkStep: number;
  savedAt: string;
}

export interface SessionSnapshotKey {
  accountKey: string;
  dateKey: string;
  scopeKey: string;
  formatMode: TrainingFormat;
  sessionMode?: TrainingSessionMode;
}

export function serializeScopeKey(scope: TrainingScope): string {
  if (scope.kind === 'all') return 'all';
  if (scope.kind === 'family') return `family:${scope.familyId}`;
  if (scope.kind === 'opening') return `opening:${scope.openingId}`;
  if (scope.kind === 'group') {
    return `group:${scope.openingId ?? 'all'}:${scope.group}`;
  }
  return `branch:${scope.branchId}`;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createSnapshotFromSession({
  key,
  session,
  taughtNodeIds,
  activeChunkStep,
  now = new Date(),
}: {
  key: Required<SessionSnapshotKey>;
  session: SessionState;
  taughtNodeIds: string[];
  activeChunkStep: number;
  now?: Date;
}): PersistedSessionSnapshot {
  const queue = session.currentCard
    ? [session.currentCard, ...session.mainQueue]
    : [...session.mainQueue];

  const mistakeCount = Object.values(session.mistakesByBranch).reduce(
    (sum, n) => sum + n,
    0
  );
  const totalLatencyMs = session.latenciesMs.reduce((sum, n) => sum + n, 0);

  return {
    accountKey: key.accountKey,
    dateKey: key.dateKey,
    scopeKey: key.scopeKey,
    formatMode: key.formatMode,
    sessionMode: key.sessionMode,
    queue,
    currentIndex: 0,
    pendingEchoQueue: session.pendingEchoQueue,
    taughtNodeIds: Array.from(new Set(taughtNodeIds)),
    completedCount: session.completedCards,
    graduatedEchoCount: session.echoGraduatedCount,
    correctCount: Math.max(0, session.totalAttempts - mistakeCount),
    totalAttempts: session.totalAttempts,
    totalInitialCards: session.totalInitialCards,
    cleanFirstTryCount: session.cleanFirstTryCount,
    totalLatencyMs,
    latenciesMs: session.latenciesMs,
    mistakesByBranch: session.mistakesByBranch,
    lastBranchId: session.lastBranchId,
    activeChunkStep,
    savedAt: now.toISOString(),
  };
}

export function restoreSessionFromSnapshot(snapshot: PersistedSessionSnapshot): {
  session: SessionState;
  taughtNodeIds: string[];
  activeChunkStep: number;
  sessionMode: TrainingSessionMode;
} {
  const safeIndex = Math.max(
    0,
    Math.min(snapshot.currentIndex, snapshot.queue.length)
  );
  const currentCard = snapshot.queue[safeIndex] ?? null;
  const mainQueue = snapshot.queue.slice(safeIndex + 1);

  return {
    session: {
      mainQueue,
      pendingEchoQueue: snapshot.pendingEchoQueue,
      currentCard,
      lastBranchId: snapshot.lastBranchId,
      totalInitialCards: snapshot.totalInitialCards,
      completedCards: snapshot.completedCount,
      cleanFirstTryCount: snapshot.cleanFirstTryCount,
      echoGraduatedCount: snapshot.graduatedEchoCount,
      totalAttempts: snapshot.totalAttempts,
      latenciesMs: snapshot.latenciesMs,
      mistakesByBranch: snapshot.mistakesByBranch,
    },
    taughtNodeIds: snapshot.taughtNodeIds,
    activeChunkStep: snapshot.activeChunkStep,
    sessionMode: snapshot.sessionMode,
  };
}

export function saveActiveSessionSnapshot(
  snapshot: PersistedSessionSnapshot
): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (
      snapshot.queue.length === 0 &&
      snapshot.pendingEchoQueue.length === 0
    ) {
      storage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      return;
    }
    storage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveSessionSnapshot(
  expected: SessionSnapshotKey
): PersistedSessionSnapshot | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSessionSnapshot>;

    const normalizeFormat = (fmt?: string) =>
      fmt === 'chunks' ? 'chunks_3' : fmt;

    if (
      parsed.accountKey !== expected.accountKey ||
      parsed.dateKey !== expected.dateKey ||
      parsed.scopeKey !== expected.scopeKey ||
      normalizeFormat(parsed.formatMode) !==
        normalizeFormat(expected.formatMode) ||
      (expected.sessionMode !== undefined &&
        parsed.sessionMode !== expected.sessionMode)
    ) {
      return null;
    }

    if (
      !Array.isArray(parsed.queue) ||
      !Array.isArray(parsed.pendingEchoQueue) ||
      typeof parsed.currentIndex !== 'number'
    ) {
      return null;
    }

    const activeCard = parsed.queue[parsed.currentIndex] as
      | Partial<SessionCard>
      | undefined;
    if (
      !activeCard ||
      typeof activeCard !== 'object' ||
      typeof activeCard.nodeId !== 'string' ||
      typeof activeCard.branchId !== 'string'
    ) {
      return null;
    }

    return {
      accountKey: parsed.accountKey,
      dateKey: parsed.dateKey,
      scopeKey: parsed.scopeKey,
      formatMode: (normalizeFormat(parsed.formatMode) ??
        'mixed') as TrainingFormat,
      sessionMode:
        parsed.sessionMode === 'cram_dry_run' ? 'cram_dry_run' : 'scientific',
      queue: parsed.queue,
      currentIndex: parsed.currentIndex,
      pendingEchoQueue: parsed.pendingEchoQueue,
      taughtNodeIds: Array.isArray(parsed.taughtNodeIds)
        ? parsed.taughtNodeIds
        : [],
      completedCount:
        typeof parsed.completedCount === 'number' ? parsed.completedCount : 0,
      graduatedEchoCount:
        typeof parsed.graduatedEchoCount === 'number'
          ? parsed.graduatedEchoCount
          : 0,
      correctCount:
        typeof parsed.correctCount === 'number' ? parsed.correctCount : 0,
      totalAttempts:
        typeof parsed.totalAttempts === 'number' ? parsed.totalAttempts : 0,
      totalInitialCards:
        typeof parsed.totalInitialCards === 'number'
          ? parsed.totalInitialCards
          : parsed.queue.length,
      cleanFirstTryCount:
        typeof parsed.cleanFirstTryCount === 'number'
          ? parsed.cleanFirstTryCount
          : 0,
      totalLatencyMs:
        typeof parsed.totalLatencyMs === 'number' ? parsed.totalLatencyMs : 0,
      latenciesMs: Array.isArray(parsed.latenciesMs) ? parsed.latenciesMs : [],
      mistakesByBranch:
        parsed.mistakesByBranch && typeof parsed.mistakesByBranch === 'object'
          ? parsed.mistakesByBranch
          : {},
      lastBranchId:
        typeof parsed.lastBranchId === 'string' ? parsed.lastBranchId : null,
      activeChunkStep:
        typeof parsed.activeChunkStep === 'number' &&
        parsed.activeChunkStep >= 0 &&
        parsed.activeChunkStep <= 4
          ? parsed.activeChunkStep
          : 0,
      savedAt:
        typeof parsed.savedAt === 'string'
          ? parsed.savedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearActiveSessionSnapshot(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
