export type FsrsStatus = 'new' | 'learning' | 'review' | 'mastered';

export interface SerializedFsrsCard {
  due: string;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  state: number;
  last_review?: string;
}

export interface NodeProgressRecord {
  nodeId: string;
  card: SerializedFsrsCard;
  attempts: number;
  lapses: number;
  avgLatencyMs: number;
  lastReviewedAt: string | null;
  status: FsrsStatus;
}

export type ProgressMap = Record<string, NodeProgressRecord>;

export interface MnemonicNote {
  text: string;
  updatedAt: string;
}

export interface DailyActivity {
  reviews: number;
  correct: number;
  sparringGames: number;
  blitzRuns: number;
  newLearned?: number;
}

export interface PlanQuizRecord {
  lastAnsweredAt: string;
  nextDueAt: string;
  streak: number;
  lastQuestionIndex?: number;
}

export interface UserProfile {
  updatedAt: string;
  notes: Record<string, MnemonicNote>;
  dailyStats: Record<string, DailyActivity>;
  blitzBestScore: number;
  dailyGoal: number;
  dailyNewLimit?: number;
  extraNewByDate?: Record<string, number>;
  extraNewUnlockedDate?: string;
  extraNewUnlockedCount?: number;
  planQuizHistory?: Record<string, PlanQuizRecord>;
  enabledOpeningIds?: string[];
  linkedAccounts: {
    lichess?: string;
    chesscom?: string;
  };
}

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

function pickNewerRecord(
  localRec: NodeProgressRecord,
  remoteRec: NodeProgressRecord
): NodeProgressRecord {
  const localMs = parseIsoMs(localRec.lastReviewedAt);
  const remoteMs = parseIsoMs(remoteRec.lastReviewedAt);

  if (localMs > remoteMs) return localRec;
  if (remoteMs > localMs) return remoteRec;
  if (localRec.attempts > remoteRec.attempts) return localRec;
  if (remoteRec.attempts > localRec.attempts) return remoteRec;
  return remoteRec;
}

export function mergeServerProgressMaps(
  incomingMap: ProgressMap,
  existingMap: ProgressMap
): ProgressMap {
  const merged: ProgressMap = {};
  const allIds = new Set([
    ...Object.keys(incomingMap),
    ...Object.keys(existingMap),
  ]);

  for (const id of allIds) {
    const inc = incomingMap[id];
    const ext = existingMap[id];
    if (inc && !ext) merged[id] = inc;
    else if (!inc && ext) merged[id] = ext;
    else if (inc && ext) merged[id] = pickNewerRecord(inc, ext);
  }
  return merged;
}

export function isValidProgressRecord(
  val: unknown,
  expectedNodeId?: string
): val is NodeProgressRecord {
  if (!val || typeof val !== 'object') return false;
  const rec = val as Record<string, unknown>;
  if (typeof rec.nodeId !== 'string' || rec.nodeId.length === 0) return false;
  if (expectedNodeId !== undefined && rec.nodeId !== expectedNodeId) {
    return false;
  }
  if (typeof rec.attempts !== 'number' || typeof rec.lapses !== 'number') {
    return false;
  }
  if (
    rec.status !== 'new' &&
    rec.status !== 'learning' &&
    rec.status !== 'review' &&
    rec.status !== 'mastered'
  ) {
    return false;
  }

  const card = rec.card as Record<string, unknown> | undefined;
  if (!card || typeof card !== 'object') return false;
  if (
    typeof card.due !== 'string' ||
    typeof card.stability !== 'number' ||
    typeof card.difficulty !== 'number' ||
    typeof card.state !== 'number'
  ) {
    return false;
  }

  return true;
}

export function createEmptyProfile(): UserProfile {
  return {
    updatedAt: new Date(0).toISOString(),
    notes: {},
    dailyStats: {},
    blitzBestScore: 0,
    dailyGoal: 15,
    dailyNewLimit: 6,
    extraNewByDate: {},
    planQuizHistory: {},
    linkedAccounts: {},
  };
}

export function isValidUserProfile(val: unknown): val is UserProfile {
  if (!val || typeof val !== 'object') return false;
  const p = val as Record<string, unknown>;
  if (typeof p.updatedAt !== 'string') return false;
  if (typeof p.blitzBestScore !== 'number' || p.blitzBestScore < 0) return false;
  if (typeof p.dailyGoal !== 'number' || p.dailyGoal < 1) return false;
  if (
    p.dailyNewLimit !== undefined &&
    (typeof p.dailyNewLimit !== 'number' || p.dailyNewLimit < 1 || p.dailyNewLimit > 50)
  ) {
    return false;
  }
  if (
    p.extraNewUnlockedCount !== undefined &&
    (typeof p.extraNewUnlockedCount !== 'number' || p.extraNewUnlockedCount < 0)
  ) {
    return false;
  }
  if (!p.notes || typeof p.notes !== 'object') return false;
  if (!p.dailyStats || typeof p.dailyStats !== 'object') return false;
  if (!p.linkedAccounts || typeof p.linkedAccounts !== 'object') return false;

  for (const note of Object.values(p.notes as Record<string, unknown>)) {
    if (!note || typeof note !== 'object') return false;
    const n = note as Record<string, unknown>;
    if (typeof n.text !== 'string' || n.text.length > 300 || typeof n.updatedAt !== 'string') {
      return false;
    }
  }

  for (const day of Object.values(p.dailyStats as Record<string, unknown>)) {
    if (!day || typeof day !== 'object') return false;
    const d = day as Record<string, unknown>;
    if (
      typeof d.reviews !== 'number' ||
      typeof d.correct !== 'number' ||
      typeof d.sparringGames !== 'number' ||
      typeof d.blitzRuns !== 'number'
    ) {
      return false;
    }
    if (d.newLearned !== undefined && typeof d.newLearned !== 'number') {
      return false;
    }
  }

  if (p.planQuizHistory !== undefined) {
    if (!p.planQuizHistory || typeof p.planQuizHistory !== 'object') {
      return false;
    }
    for (const rec of Object.values(p.planQuizHistory as Record<string, unknown>)) {
      if (!rec || typeof rec !== 'object') return false;
      const r = rec as Record<string, unknown>;
      if (
        typeof r.lastAnsweredAt !== 'string' ||
        typeof r.nextDueAt !== 'string' ||
        typeof r.streak !== 'number' ||
        r.streak < 0 ||
        (r.lastQuestionIndex !== undefined &&
          (typeof r.lastQuestionIndex !== 'number' || r.lastQuestionIndex < 0))
      ) {
        return false;
      }
    }
  }

  if (p.enabledOpeningIds !== undefined) {
    if (
      !Array.isArray(p.enabledOpeningIds) ||
      p.enabledOpeningIds.some((id) => typeof id !== 'string' || id.length === 0)
    ) {
      return false;
    }
  }

  return true;
}

function normalizeServerDailyNewLimit(limit: unknown): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
    return 6;
  }
  if (limit <= 5) return 4;
  if (limit <= 8) return 6;
  return 10;
}

export function mergeServerProfiles(
  incoming: UserProfile,
  existing: UserProfile | undefined
): UserProfile {
  if (!existing) return incoming;

  const notes: Record<string, MnemonicNote> = { ...existing.notes };
  for (const [nodeId, note] of Object.entries(incoming.notes)) {
    const prev = notes[nodeId];
    if (!prev || parseIsoMs(note.updatedAt) >= parseIsoMs(prev.updatedAt)) {
      notes[nodeId] = {
        text: note.text.slice(0, 240),
        updatedAt: note.updatedAt,
      };
    }
  }

  const dailyStats: Record<string, DailyActivity> = { ...existing.dailyStats };
  for (const [dateKey, day] of Object.entries(incoming.dailyStats)) {
    const prev = dailyStats[dateKey];
    if (!prev) {
      dailyStats[dateKey] = {
        ...day,
        newLearned: day.newLearned ?? 0,
      };
    } else {
      dailyStats[dateKey] = {
        reviews: Math.max(prev.reviews, day.reviews),
        correct: Math.max(prev.correct, day.correct),
        sparringGames: Math.max(prev.sparringGames, day.sparringGames),
        blitzRuns: Math.max(prev.blitzRuns, day.blitzRuns),
        newLearned: Math.max(prev.newLearned ?? 0, day.newLearned ?? 0),
      };
    }
  }

  const extraNewByDate: Record<string, number> = {
    ...(existing.extraNewByDate ?? {}),
  };
  for (const [dateKey, count] of Object.entries(incoming.extraNewByDate ?? {})) {
    extraNewByDate[dateKey] = Math.max(extraNewByDate[dateKey] ?? 0, count);
  }
  if (incoming.extraNewUnlockedDate && typeof incoming.extraNewUnlockedCount === 'number') {
    extraNewByDate[incoming.extraNewUnlockedDate] = Math.max(
      extraNewByDate[incoming.extraNewUnlockedDate] ?? 0,
      incoming.extraNewUnlockedCount
    );
  }
  if (existing.extraNewUnlockedDate && typeof existing.extraNewUnlockedCount === 'number') {
    extraNewByDate[existing.extraNewUnlockedDate] = Math.max(
      extraNewByDate[existing.extraNewUnlockedDate] ?? 0,
      existing.extraNewUnlockedCount
    );
  }

  const latestExtraDate = Object.keys(extraNewByDate).sort().at(-1);

  const incNewer = parseIsoMs(incoming.updatedAt) >= parseIsoMs(existing.updatedAt);
  const linkedAccounts = {
    ...(incNewer ? existing.linkedAccounts : incoming.linkedAccounts),
    ...(incNewer ? incoming.linkedAccounts : existing.linkedAccounts),
  };

  const planQuizHistory: Record<string, PlanQuizRecord> = {
    ...(existing.planQuizHistory ?? {}),
  };
  for (const [branchId, rec] of Object.entries(incoming.planQuizHistory ?? {})) {
    const prev = planQuizHistory[branchId];
    if (
      !prev ||
      parseIsoMs(rec.lastAnsweredAt) >= parseIsoMs(prev.lastAnsweredAt)
    ) {
      planQuizHistory[branchId] = rec;
    }
  }

  return {
    updatedAt:
      parseIsoMs(incoming.updatedAt) >= parseIsoMs(existing.updatedAt)
        ? incoming.updatedAt
        : existing.updatedAt,
    notes,
    dailyStats,
    blitzBestScore: Math.max(existing.blitzBestScore, incoming.blitzBestScore),
    dailyGoal: incNewer ? incoming.dailyGoal : existing.dailyGoal,
    dailyNewLimit: normalizeServerDailyNewLimit(
      incNewer
        ? (incoming.dailyNewLimit ?? existing.dailyNewLimit)
        : (existing.dailyNewLimit ?? incoming.dailyNewLimit)
    ),
    extraNewByDate,
    ...(latestExtraDate
      ? {
          extraNewUnlockedDate: latestExtraDate,
          extraNewUnlockedCount: extraNewByDate[latestExtraDate],
        }
      : {}),
    ...(Object.keys(planQuizHistory).length > 0 ? { planQuizHistory } : {}),
    ...(incNewer
      ? incoming.enabledOpeningIds !== undefined
        ? { enabledOpeningIds: incoming.enabledOpeningIds }
        : existing.enabledOpeningIds !== undefined
          ? { enabledOpeningIds: existing.enabledOpeningIds }
          : {}
      : existing.enabledOpeningIds !== undefined
        ? { enabledOpeningIds: existing.enabledOpeningIds }
        : incoming.enabledOpeningIds !== undefined
          ? { enabledOpeningIds: incoming.enabledOpeningIds }
          : {}),
    linkedAccounts,
  };
}
