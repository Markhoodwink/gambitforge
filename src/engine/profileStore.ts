import type {
  DailyActivity,
  MnemonicNote,
  PlanQuizRecord,
  TrainingFormat,
  TrainingStrictness,
  UserProfile,
} from '../types/opening';

const PROFILE_STORAGE_KEY = 'gambitforge_profile_v1';
const TRAINING_PREFS_KEY = 'gambitforge_training_prefs_v1';

export const DAILY_NEW_PRESETS = [4, 6, 10] as const;

/**
 * Normalizes legacy daily new-card limits (e.g. 5 -> 4, 8 -> 6, 12 -> 10)
 * onto the active `[4, 6, 10]` presets so UI controls always match cleanly.
 */
export function normalizeDailyNewLimit(limit: unknown): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
    return 6;
  }
  if (limit <= 5) return 4;
  if (limit <= 8) return 6;
  return 10;
}

interface StoredTrainingPrefs {
  strictness?: unknown;
  format?: unknown;
}

export function loadTrainingStrictness(): TrainingStrictness {
  const storage = getStorage();
  if (!storage) return 'strict';
  try {
    const raw = storage.getItem(TRAINING_PREFS_KEY);
    if (!raw) return 'strict';
    const parsed = JSON.parse(raw) as StoredTrainingPrefs;
    return parsed.strictness === 'flexible' ? 'flexible' : 'strict';
  } catch {
    return 'strict';
  }
}

export function saveTrainingStrictness(strictness: TrainingStrictness): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(TRAINING_PREFS_KEY);
    const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    storage.setItem(
      TRAINING_PREFS_KEY,
      JSON.stringify({ ...prev, strictness })
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadTrainingFormat(): TrainingFormat {
  const storage = getStorage();
  if (!storage) return 'mixed';
  try {
    const raw = storage.getItem(TRAINING_PREFS_KEY);
    if (!raw) return 'mixed';
    const parsed = JSON.parse(raw) as StoredTrainingPrefs;
    if (parsed.format === 'chunks') {
      return 'chunks_3';
    }
    if (
      parsed.format === 'single' ||
      parsed.format === 'chunks_3' ||
      parsed.format === 'chunks_4' ||
      parsed.format === 'chunks_5'
    ) {
      return parsed.format;
    }
    return 'mixed';
  } catch {
    return 'mixed';
  }
}

export function saveTrainingFormat(format: TrainingFormat): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(TRAINING_PREFS_KEY);
    const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    storage.setItem(TRAINING_PREFS_KEY, JSON.stringify({ ...prev, format }));
  } catch {
    // Ignore storage errors
  }
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createDefaultProfile(): UserProfile {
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

export function loadProfile(): UserProfile {
  const storage = getStorage();
  if (!storage) return createDefaultProfile();
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date(0).toISOString(),
      notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
      dailyStats:
        parsed.dailyStats && typeof parsed.dailyStats === 'object'
          ? parsed.dailyStats
          : {},
      blitzBestScore:
        typeof parsed.blitzBestScore === 'number' ? parsed.blitzBestScore : 0,
      dailyGoal:
        typeof parsed.dailyGoal === 'number' && parsed.dailyGoal > 0
          ? parsed.dailyGoal
          : 15,
      dailyNewLimit: normalizeDailyNewLimit(parsed.dailyNewLimit),
      extraNewByDate:
        parsed.extraNewByDate && typeof parsed.extraNewByDate === 'object'
          ? parsed.extraNewByDate
          : {},
      planQuizHistory:
        parsed.planQuizHistory && typeof parsed.planQuizHistory === 'object'
          ? parsed.planQuizHistory
          : {},
      ...(Array.isArray(parsed.enabledOpeningIds)
        ? {
            enabledOpeningIds: parsed.enabledOpeningIds.filter(
              (id): id is string => typeof id === 'string' && id.length > 0
            ),
          }
        : {}),
      linkedAccounts:
        parsed.linkedAccounts && typeof parsed.linkedAccounts === 'object'
          ? parsed.linkedAccounts
          : {},
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: UserProfile): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function clearProfile(): UserProfile {
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(PROFILE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return createDefaultProfile();
}

export function getDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function recordProfileActivity(
  profile: UserProfile,
  delta: {
    reviews?: number;
    correct?: number;
    sparringGames?: number;
    blitzRuns?: number;
    newLearned?: number;
  },
  now: Date = new Date()
): UserProfile {
  const key = getDateKey(now);
  const prev: DailyActivity = profile.dailyStats[key] ?? {
    reviews: 0,
    correct: 0,
    sparringGames: 0,
    blitzRuns: 0,
    newLearned: 0,
  };

  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    dailyStats: {
      ...profile.dailyStats,
      [key]: {
        reviews: prev.reviews + (delta.reviews ?? 0),
        correct: prev.correct + (delta.correct ?? 0),
        sparringGames: prev.sparringGames + (delta.sparringGames ?? 0),
        blitzRuns: prev.blitzRuns + (delta.blitzRuns ?? 0),
        newLearned: (prev.newLearned ?? 0) + (delta.newLearned ?? 0),
      },
    },
  };
  saveProfile(next);
  return next;
}

export function setDailyNewLimit(
  profile: UserProfile,
  limit: number,
  now: Date = new Date()
): UserProfile {
  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    dailyNewLimit: normalizeDailyNewLimit(limit),
  };
  saveProfile(next);
  return next;
}

export function unlockExtraNewToday(
  profile: UserProfile,
  amount = 4,
  now: Date = new Date()
): UserProfile {
  const key = getDateKey(now);
  const prevExtra = getExtraNewForDate(profile, key);
  const nextExtra = prevExtra + Math.max(1, amount);
  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    extraNewUnlockedDate: key,
    extraNewUnlockedCount: nextExtra,
    extraNewByDate: {
      ...(profile.extraNewByDate ?? {}),
      [key]: nextExtra,
    },
  };
  saveProfile(next);
  return next;
}

function getExtraNewForDate(profile: UserProfile, dateKey: string): number {
  const fromMap = profile.extraNewByDate?.[dateKey] ?? 0;
  const fromSingle =
    profile.extraNewUnlockedDate === dateKey
      ? (profile.extraNewUnlockedCount ?? 0)
      : 0;
  return Math.max(fromMap, fromSingle);
}

export function getRemainingNewToday(
  profile: UserProfile,
  now: Date = new Date()
): number {
  const key = getDateKey(now);
  const baseLimit = normalizeDailyNewLimit(profile.dailyNewLimit);
  const extra = getExtraNewForDate(profile, key);
  const learnedToday = profile.dailyStats[key]?.newLearned ?? 0;
  return Math.max(0, baseLimit + extra - learnedToday);
}

/**
 * Updates per-branch middlegame plan quiz cooldown:
 * - Correct: streak 1 -> 3d, 2 -> 7d, 3 -> 14d, 4+ -> 30d
 * - Wrong: streak = 0 -> 1d (tomorrow)
 */
export function recordPlanQuizAnswer(
  profile: UserProfile,
  branchId: string,
  correct: boolean,
  now: Date = new Date(),
  questionIndex?: number
): UserProfile {
  const prev = profile.planQuizHistory?.[branchId];
  const nextStreak = correct ? (prev?.streak ?? 0) + 1 : 0;
  const cooldownDays = !correct
    ? 1
    : nextStreak === 1
      ? 3
      : nextStreak === 2
        ? 7
        : nextStreak === 3
          ? 14
          : 30;
  const nextDueAt = new Date(
    now.getTime() + cooldownDays * 86400000
  ).toISOString();

  const resolvedQuestionIndex =
    typeof questionIndex === 'number' && questionIndex >= 0
      ? questionIndex
      : prev?.lastQuestionIndex;

  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    planQuizHistory: {
      ...(profile.planQuizHistory ?? {}),
      [branchId]: {
        lastAnsweredAt: now.toISOString(),
        nextDueAt,
        streak: nextStreak,
        ...(resolvedQuestionIndex !== undefined
          ? { lastQuestionIndex: resolvedQuestionIndex }
          : {}),
      },
    },
  };
  saveProfile(next);
  return next;
}

export function setMnemonicNote(
  profile: UserProfile,
  nodeId: string,
  text: string,
  now: Date = new Date()
): UserProfile {
  const trimmed = text.trim().slice(0, 240);
  const nextNotes: Record<string, MnemonicNote> = { ...profile.notes };
  nextNotes[nodeId] = {
    text: trimmed,
    updatedAt: now.toISOString(),
  };

  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    notes: nextNotes,
  };
  saveProfile(next);
  return next;
}

export function updateBlitzBest(
  profile: UserProfile,
  score: number,
  now: Date = new Date()
): UserProfile {
  if (score <= profile.blitzBestScore) return profile;
  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    blitzBestScore: score,
  };
  saveProfile(next);
  return next;
}

export function setDailyGoal(
  profile: UserProfile,
  goal: number,
  now: Date = new Date()
): UserProfile {
  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    dailyGoal: Math.max(5, Math.min(100, goal)),
  };
  saveProfile(next);
  return next;
}

export function setLinkedAccount(
  profile: UserProfile,
  platform: 'lichess' | 'chesscom',
  username: string,
  now: Date = new Date()
): UserProfile {
  const next: UserProfile = {
    ...profile,
    updatedAt: now.toISOString(),
    linkedAccounts: {
      ...profile.linkedAccounts,
      [platform]: username.trim(),
    },
  };
  saveProfile(next);
  return next;
}

export function mergeClientProfiles(
  local: UserProfile,
  remote: UserProfile
): UserProfile {
  const notes: Record<string, MnemonicNote> = { ...remote.notes };
  for (const [id, note] of Object.entries(local.notes)) {
    const prev = notes[id];
    if (!prev || Date.parse(note.updatedAt) >= Date.parse(prev.updatedAt)) {
      notes[id] = note;
    }
  }

  const dailyStats: Record<string, DailyActivity> = { ...remote.dailyStats };
  for (const [dayKey, day] of Object.entries(local.dailyStats)) {
    const prev = dailyStats[dayKey];
    if (!prev) {
      dailyStats[dayKey] = { ...day, newLearned: day.newLearned ?? 0 };
    } else {
      dailyStats[dayKey] = {
        reviews: Math.max(prev.reviews, day.reviews),
        correct: Math.max(prev.correct, day.correct),
        sparringGames: Math.max(prev.sparringGames, day.sparringGames),
        blitzRuns: Math.max(prev.blitzRuns, day.blitzRuns),
        newLearned: Math.max(prev.newLearned ?? 0, day.newLearned ?? 0),
      };
    }
  }

  const extraNewByDate: Record<string, number> = {
    ...(remote.extraNewByDate ?? {}),
  };
  for (const [dayKey, count] of Object.entries(local.extraNewByDate ?? {})) {
    extraNewByDate[dayKey] = Math.max(extraNewByDate[dayKey] ?? 0, count);
  }
  if (local.extraNewUnlockedDate && typeof local.extraNewUnlockedCount === 'number') {
    extraNewByDate[local.extraNewUnlockedDate] = Math.max(
      extraNewByDate[local.extraNewUnlockedDate] ?? 0,
      local.extraNewUnlockedCount
    );
  }
  if (remote.extraNewUnlockedDate && typeof remote.extraNewUnlockedCount === 'number') {
    extraNewByDate[remote.extraNewUnlockedDate] = Math.max(
      extraNewByDate[remote.extraNewUnlockedDate] ?? 0,
      remote.extraNewUnlockedCount
    );
  }
  const latestExtraDate = Object.keys(extraNewByDate).sort().at(-1);

  const planQuizHistory: Record<string, PlanQuizRecord> = {
    ...(remote.planQuizHistory ?? {}),
  };
  for (const [branchId, rec] of Object.entries(local.planQuizHistory ?? {})) {
    const prev = planQuizHistory[branchId];
    if (
      !prev ||
      Date.parse(rec.lastAnsweredAt) >= Date.parse(prev.lastAnsweredAt)
    ) {
      planQuizHistory[branchId] = rec;
    }
  }

  const localNewer = Date.parse(local.updatedAt) >= Date.parse(remote.updatedAt);
  return {
    updatedAt: localNewer ? local.updatedAt : remote.updatedAt,
    notes,
    dailyStats,
    blitzBestScore: Math.max(local.blitzBestScore, remote.blitzBestScore),
    dailyGoal: localNewer ? local.dailyGoal : remote.dailyGoal,
    dailyNewLimit: normalizeDailyNewLimit(
      localNewer
        ? (local.dailyNewLimit ?? remote.dailyNewLimit)
        : (remote.dailyNewLimit ?? local.dailyNewLimit)
    ),
    extraNewByDate,
    ...(latestExtraDate
      ? {
          extraNewUnlockedDate: latestExtraDate,
          extraNewUnlockedCount: extraNewByDate[latestExtraDate],
        }
      : {}),
    planQuizHistory,
    ...(localNewer
      ? local.enabledOpeningIds !== undefined
        ? { enabledOpeningIds: local.enabledOpeningIds }
        : remote.enabledOpeningIds !== undefined
          ? { enabledOpeningIds: remote.enabledOpeningIds }
          : {}
      : remote.enabledOpeningIds !== undefined
        ? { enabledOpeningIds: remote.enabledOpeningIds }
        : local.enabledOpeningIds !== undefined
          ? { enabledOpeningIds: local.enabledOpeningIds }
          : {}),
    linkedAccounts: {
      ...(localNewer ? remote.linkedAccounts : local.linkedAccounts),
      ...(localNewer ? local.linkedAccounts : remote.linkedAccounts),
    },
  };
}

export interface StreakStats {
  currentStreak: number;
  bestStreak: number;
  todayReviews: number;
  todayCorrect: number;
  dailyGoal: number;
}

function isDayActive(day: DailyActivity | undefined): boolean {
  if (!day) return false;
  return day.reviews > 0 || day.sparringGames > 0 || day.blitzRuns > 0;
}

export function computeStreakStats(
  profile: UserProfile,
  now: Date = new Date()
): StreakStats {
  const todayKey = getDateKey(now);
  const today = profile.dailyStats[todayKey];
  const todayReviews = today?.reviews ?? 0;
  const todayCorrect = today?.correct ?? 0;

  // Current streak: count backwards from today (or yesterday if today not active yet)
  let currentStreak = 0;
  const cursor = new Date(now);
  if (!isDayActive(profile.dailyStats[getDateKey(cursor)])) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (isDayActive(profile.dailyStats[getDateKey(cursor)])) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Best streak across recorded dates
  const activeDates = Object.entries(profile.dailyStats)
    .filter(([, d]) => isDayActive(d))
    .map(([k]) => k)
    .sort();

  let bestStreak = currentStreak;
  let run = 0;
  let prevMs: number | null = null;
  for (const dateStr of activeDates) {
    const ms = Date.parse(`${dateStr}T00:00:00Z`);
    if (prevMs !== null && Math.round((ms - prevMs) / 86400000) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevMs = ms;
  }

  return {
    currentStreak,
    bestStreak,
    todayReviews,
    todayCorrect,
    dailyGoal: profile.dailyGoal || 15,
  };
}
