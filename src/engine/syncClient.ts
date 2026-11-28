import { saveProgress } from './progressStore';
import { mergeClientProfiles, saveProfile } from './profileStore';
import { mergeProgressMaps } from './syncMerge';
import type { ProgressMap, UserProfile } from '../types/opening';

const AUTH_STORAGE_KEY = 'gambitforge_auth_v1';

export interface AuthSession {
  token: string;
  username: string;
}

export type SyncStatus = 'guest' | 'synced' | 'syncing' | 'offline' | 'error';

export class SyncApiError extends Error {
  readonly status: number;
  readonly isNetwork: boolean;

  constructor(message: string, status = 0, isNetwork = false) {
    super(message);
    this.status = status;
    this.isNetwork = isNetwork;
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

export function loadAuthSession(): AuthSession | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed.username === 'string' &&
      parsed.username.length > 0
    ) {
      return { token: parsed.token, username: parsed.username };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function clearAuthSession(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function apiJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    throw new SyncApiError('Нет связи с сервером.', 0, true);
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Empty or non-JSON response
  }

  if (!res.ok) {
    const serverMsg =
      data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Ошибка сервера (${res.status}).`;
    throw new SyncApiError(serverMsg, res.status, false);
  }

  return data as T;
}

function mapsDiffer(a: ProgressMap, b: ProgressMap): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return true;
  for (const key of keysA) {
    const recA = a[key];
    const recB = b[key];
    if (!recB) return true;
    if (
      recA.attempts !== recB.attempts ||
      recA.lastReviewedAt !== recB.lastReviewedAt ||
      recA.lapses !== recB.lapses
    ) {
      return true;
    }
  }
  return false;
}

interface AuthResponse {
  token: string;
  user: { id: string; username: string };
  progress: {
    version: 2;
    updatedAt: string;
    revision: number;
    payload: ProgressMap;
  } | null;
}

interface ProgressResponse {
  progress: {
    version: 2;
    updatedAt: string;
    revision: number;
    payload: ProgressMap;
  } | null;
}

interface PutProgressResponse {
  updatedAt: string;
  revision: number;
  payload: ProgressMap;
}

export async function apiRegister(
  username: string,
  password: string,
  localProgress: ProgressMap
): Promise<{
  session: AuthSession;
  mergedProgress: ProgressMap;
  syncedAt: string;
}> {
  const data = await apiJson<AuthResponse>('./api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });

  const session: AuthSession = {
    token: data.token,
    username: data.user.username,
  };
  saveAuthSession(session);

  let syncedAt = new Date().toISOString();
  if (Object.keys(localProgress).length > 0) {
    const pushed = await apiPushProgress(session.token, localProgress, false);
    syncedAt = pushed.updatedAt;
    saveProgress(pushed.payload);
    return { session, mergedProgress: pushed.payload, syncedAt };
  }

  return { session, mergedProgress: localProgress, syncedAt };
}

export async function apiLogin(
  username: string,
  password: string,
  localProgress: ProgressMap
): Promise<{
  session: AuthSession;
  mergedProgress: ProgressMap;
  syncedAt: string;
}> {
  const data = await apiJson<AuthResponse>('./api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });

  const session: AuthSession = {
    token: data.token,
    username: data.user.username,
  };
  saveAuthSession(session);

  const remotePayload = data.progress?.payload ?? {};
  const merged = mergeProgressMaps(localProgress, remotePayload);
  saveProgress(merged);

  let syncedAt = data.progress?.updatedAt ?? new Date().toISOString();
  if (mapsDiffer(merged, remotePayload)) {
    const pushed = await apiPushProgress(session.token, merged, false);
    syncedAt = pushed.updatedAt;
    saveProgress(pushed.payload);
    return { session, mergedProgress: pushed.payload, syncedAt };
  }

  return { session, mergedProgress: merged, syncedAt };
}

export async function apiCheckMe(
  token: string
): Promise<
  | { status: 'ok'; username: string }
  | { status: 'unauthorized' }
  | { status: 'offline' }
> {
  try {
    const data = await apiJson<{ user: { id: string; username: string } }>(
      './api/auth/me',
      { method: 'GET' },
      token
    );
    return { status: 'ok', username: data.user.username };
  } catch (err) {
    if (err instanceof SyncApiError && err.status === 401) {
      return { status: 'unauthorized' };
    }
    return { status: 'offline' };
  }
}

export async function apiLogout(token: string): Promise<void> {
  try {
    await apiJson<{ ok: boolean }>(
      './api/auth/logout',
      { method: 'POST' },
      token
    );
  } catch {
    // Even if offline, clear local auth session
  } finally {
    clearAuthSession();
  }
}

export async function apiPushProgress(
  token: string,
  payload: ProgressMap,
  replace = false
): Promise<PutProgressResponse> {
  return apiJson<PutProgressResponse>(
    './api/progress',
    {
      method: 'PUT',
      body: JSON.stringify({
        payload,
        clientUpdatedAt: new Date().toISOString(),
        replace,
      }),
    },
    token
  );
}

export async function apiPullProgress(
  token: string,
  localProgress: ProgressMap
): Promise<{ mergedProgress: ProgressMap; syncedAt: string }> {
  const data = await apiJson<ProgressResponse>(
    './api/progress',
    { method: 'GET' },
    token
  );

  const remotePayload = data.progress?.payload ?? {};
  const merged = mergeProgressMaps(localProgress, remotePayload);
  saveProgress(merged);

  let syncedAt = data.progress?.updatedAt ?? new Date().toISOString();
  if (mapsDiffer(merged, remotePayload)) {
    const pushed = await apiPushProgress(token, merged, false);
    syncedAt = pushed.updatedAt;
    saveProgress(pushed.payload);
    return { mergedProgress: pushed.payload, syncedAt };
  }

  return { mergedProgress: merged, syncedAt };
}

export async function apiPushProfile(
  token: string,
  profile: UserProfile
): Promise<UserProfile> {
  const data = await apiJson<{ profile: UserProfile }>(
    './api/profile',
    {
      method: 'PUT',
      body: JSON.stringify({ profile }),
    },
    token
  );
  saveProfile(data.profile);
  return data.profile;
}

export async function apiPullProfile(
  token: string,
  localProfile: UserProfile
): Promise<UserProfile> {
  const data = await apiJson<{ profile: UserProfile | null }>(
    './api/profile',
    { method: 'GET' },
    token
  );

  if (!data.profile) {
    if (
      Object.keys(localProfile.notes).length > 0 ||
      Object.keys(localProfile.dailyStats).length > 0 ||
      localProfile.blitzBestScore > 0
    ) {
      return apiPushProfile(token, localProfile);
    }
    return localProfile;
  }

  const merged = mergeClientProfiles(localProfile, data.profile);
  saveProfile(merged);

  const needsPush =
    JSON.stringify(merged) !== JSON.stringify(data.profile);
  if (needsPush) {
    return apiPushProfile(token, merged);
  }
  return merged;
}

export function formatLastSyncedRussian(iso: string | null): string {
  if (!iso) return 'Ожидание синхронизации';
  const diffSec = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 30) return 'Синхронизировано только что';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `Синхронизировано ${diffMin} мин назад`;
  const diffHr = Math.round(diffMin / 60);
  return `Синхронизировано ${diffHr} ч назад`;
}
