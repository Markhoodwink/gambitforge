import type {
  DailyActivity,
  MnemonicNote,
  TrainingStrictness,
  UserProfile,
} from '../types/opening';

const PROFILE_STORAGE_KEY = 'gambitforge_profile_v1';
const TRAINING_PREFS_KEY = 'gambitforge_training_prefs_v1';

export function loadTrainingStrictness(): TrainingStrictness {
  const storage = getStorage();
  if (!storage) return 'strict';
  try {
    const raw = storage.getItem(TRAINING_PREFS_KEY);
    if (!raw) return 'strict';
    const parsed = JSON.parse(raw) as { strictness?: unknown };
    return parsed.strictness === 'flexible' ? 'flexible' : 'strict';
  } catch {
    return 'strict';
  }
}

export function saveTrainingStrictness(strictness: TrainingStrictness): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(TRAINING_PREFS_KEY, JSON.stringify({ strictness }));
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
  },
  now: Date = new Date()
): UserProfile {
  const key = getDateKey(now);
  const prev: DailyActivity = profile.dailyStats[key] ?? {
    reviews: 0,
    correct: 0,
    sparringGames: 0,
    blitzRuns: 0,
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
      dailyStats[dayKey] = { ...day };
    } else {
      dailyStats[dayKey] = {
        reviews: Math.max(prev.reviews, day.reviews),
        correct: Math.max(prev.correct, day.correct),
        sparringGames: Math.max(prev.sparringGames, day.sparringGames),
        blitzRuns: Math.max(prev.blitzRuns, day.blitzRuns),
      };
    }
  }

  const localNewer = Date.parse(local.updatedAt) >= Date.parse(remote.updatedAt);
  return {
    updatedAt: localNewer ? local.updatedAt : remote.updatedAt,
    notes,
    dailyStats,
    blitzBestScore: Math.max(local.blitzBestScore, remote.blitzBestScore),
    dailyGoal: localNewer ? local.dailyGoal : remote.dailyGoal,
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
