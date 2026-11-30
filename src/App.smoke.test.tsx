import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import {
  OPENINGS_REGISTRY,
  OPENING_FAMILIES,
} from './data/openingsRegistry';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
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

describe('App full-mount smoke render & registry initialization', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const storage = createMemoryStorage();
    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage: storage,
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('initializes OPENINGS_REGISTRY and OPENING_FAMILIES cleanly without circular undefined exports', () => {
    expect(OPENINGS_REGISTRY).toHaveLength(6);
    expect(OPENING_FAMILIES).toHaveLength(2);
    for (const deck of OPENINGS_REGISTRY) {
      expect(deck.id).toBeTruthy();
      expect(deck.familyId).toBeTruthy();
      expect(deck.branches.length).toBeGreaterThan(0);
    }
    for (const family of OPENING_FAMILIES) {
      expect(family.id).toBeTruthy();
      expect(family.deckIds.length).toBeGreaterThan(0);
    }
  });

  it('renders <App /> cleanly with empty localStorage', () => {
    const html = renderToString(<App />);
    expect(html).toContain('GambitForge');
    expect(html).toContain('Тренировка');
    expect(html).toContain('Ветки');
    expect(html).toContain('Спарринг');
    expect(html).toContain('Карта');
  });

  it('renders <App /> cleanly with legacy v0.14.6 localStorage payloads and malformed session cache', () => {
    const today = new Date().toISOString().slice(0, 10);
    const storage = createMemoryStorage({
      gambitforge_site_theme_v1: 'oxford',
      gambitforge_board_theme_v1: 'oxford',
      gambitforge_training_prefs_v1: JSON.stringify({
        strictness: 'strict',
        format: 'chunks',
      }),
      gambitforge_profile_v1: JSON.stringify({
        updatedAt: '2026-11-29T12:00:00.000Z',
        dailyGoal: 15,
        dailyNewLimit: 8,
        enabledOpeningIds: ['queens-gambit', 'sicilian-najdorf'],
        notes: {},
        dailyStats: {},
        blitzBestScore: 420,
        linkedAccounts: {},
      }),
      gambitforge_active_session_v1: JSON.stringify({
        accountKey: 'guest',
        dateKey: today,
        scopeKey: 'all',
        formatMode: 'chunks',
        sessionMode: 'scientific',
        queue: [
          {
            nodeId: 'nonexistent-legacy-node',
            branchId: 'qgd-exchange-main',
            poolShare: 15,
            kind: 'due',
            phase: 'test',
            fromEchoBuffer: false,
          },
        ],
        currentIndex: 0,
        pendingEchoQueue: [],
      }),
    });

    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage: storage,
    };

    const html = renderToString(<App />);
    expect(html).toContain('GambitForge');
    expect(html).toContain('Тренировка');

    // Also verify corrupted JSON in active session never throws
    storage.setItem('gambitforge_active_session_v1', '{bad-json');
    const html2 = renderToString(<App />);
    expect(html2).toContain('GambitForge');
  });
});
