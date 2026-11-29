import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearActiveSessionSnapshot,
  createSnapshotFromSession,
  loadActiveSessionSnapshot,
  restoreSessionFromSnapshot,
  saveActiveSessionSnapshot,
  serializeScopeKey,
} from './sessionPersistence';
import { createSessionState, type SessionCard } from './sessionQueue';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeSampleCards(): SessionCard[] {
  return [
    {
      nodeId: 'n1',
      branchId: 'qgd-exchange-main',
      poolShare: 25,
      kind: 'new',
      phase: 'teach',
      fromEchoBuffer: false,
      exerciseType: 'single',
    },
    {
      nodeId: 'n2',
      branchId: 'slav-early-bf5',
      poolShare: 18,
      kind: 'due',
      phase: 'test',
      fromEchoBuffer: false,
      exerciseType: 'chunk3',
      chunkNodeIds: ['n2', 'n3', 'n4'],
    },
  ];
}

describe('sessionPersistence across tab switches and restarts', () => {
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: memoryStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('saves and restores active queue, pendingEchoQueue, taughtNodeIds, and activeChunkStep cleanly', () => {
    const baseState = createSessionState(makeSampleCards());
    const withEcho = {
      ...baseState,
      pendingEchoQueue: [
        {
          card: {
            nodeId: 'n0',
            branchId: 'qgd-exchange-main',
            poolShare: 25,
            kind: 'new' as const,
            phase: 'echo' as const,
            fromEchoBuffer: true,
          },
          cooldown: 2,
        },
      ],
      completedCards: 2,
      echoGraduatedCount: 1,
      totalAttempts: 3,
      latenciesMs: [2100, 3400, 4000],
      mistakesByBranch: { 'slav-early-bf5': 1 },
    };

    const scopeKey = serializeScopeKey({
      kind: 'group',
      group: 'e6',
    });
    const snapshot = createSnapshotFromSession({
      key: {
        accountKey: 'grandmaster',
        dateKey: '2026-11-29',
        scopeKey,
        formatMode: 'mixed',
        sessionMode: 'scientific',
      },
      session: withEcho,
      taughtNodeIds: ['n0'],
      activeChunkStep: 1,
    });
    saveActiveSessionSnapshot(snapshot);

    const loaded = loadActiveSessionSnapshot({
      accountKey: 'grandmaster',
      dateKey: '2026-11-29',
      scopeKey,
      formatMode: 'mixed',
    });
    expect(loaded).not.toBeNull();
    expect(loaded!.taughtNodeIds).toEqual(['n0']);
    expect(loaded!.pendingEchoQueue).toHaveLength(1);
    expect(loaded!.completedCount).toBe(2);
    expect(loaded!.graduatedEchoCount).toBe(1);
    expect(loaded!.correctCount).toBe(2);
    expect(loaded!.totalLatencyMs).toBe(9500);
    expect(loaded!.activeChunkStep).toBe(1);

    const restored = restoreSessionFromSnapshot(loaded!);
    expect(restored.session.currentCard?.nodeId).toBe('n1');
    expect(restored.session.mainQueue).toHaveLength(1);
    expect(restored.session.pendingEchoQueue).toHaveLength(1);
    expect(restored.taughtNodeIds).toEqual(['n0']);
    expect(restored.activeChunkStep).toBe(1);
  });

  it('invalidates snapshot on account, date, scope, or format mismatch and clear', () => {
    const state = createSessionState(makeSampleCards());
    const snapshot = createSnapshotFromSession({
      key: {
        accountKey: 'guest',
        dateKey: '2026-11-29',
        scopeKey: 'all',
        formatMode: 'mixed',
        sessionMode: 'scientific',
      },
      session: state,
      taughtNodeIds: [],
      activeChunkStep: 0,
    });
    saveActiveSessionSnapshot(snapshot);

    expect(
      loadActiveSessionSnapshot({
        accountKey: 'other-user',
        dateKey: '2026-11-29',
        scopeKey: 'all',
        formatMode: 'mixed',
      })
    ).toBeNull();

    expect(
      loadActiveSessionSnapshot({
        accountKey: 'guest',
        dateKey: '2026-11-30',
        scopeKey: 'all',
        formatMode: 'mixed',
      })
    ).toBeNull();

    expect(
      loadActiveSessionSnapshot({
        accountKey: 'guest',
        dateKey: '2026-11-29',
        scopeKey: 'branch:slav-early-bf5',
        formatMode: 'mixed',
      })
    ).toBeNull();

    expect(
      loadActiveSessionSnapshot({
        accountKey: 'guest',
        dateKey: '2026-11-29',
        scopeKey: 'all',
        formatMode: 'chunks',
      })
    ).toBeNull();

    clearActiveSessionSnapshot();
    expect(
      loadActiveSessionSnapshot({
        accountKey: 'guest',
        dateKey: '2026-11-29',
        scopeKey: 'all',
        formatMode: 'mixed',
      })
    ).toBeNull();
  });

  it('maps legacy chunks format to chunks_3 and preserves activeChunkStep up to 4', () => {
    const state = createSessionState(makeSampleCards());
    const snapshot = createSnapshotFromSession({
      key: {
        accountKey: 'user-chunks',
        dateKey: '2026-11-29',
        scopeKey: 'all',
        formatMode: 'chunks',
        sessionMode: 'scientific',
      },
      session: state,
      taughtNodeIds: [],
      activeChunkStep: 3,
    });
    saveActiveSessionSnapshot(snapshot);

    const loaded = loadActiveSessionSnapshot({
      accountKey: 'user-chunks',
      dateKey: '2026-11-29',
      scopeKey: 'all',
      formatMode: 'chunks_3',
    });
    expect(loaded).not.toBeNull();
    expect(loaded!.formatMode).toBe('chunks_3');
    expect(loaded!.activeChunkStep).toBe(3);
  });
});
