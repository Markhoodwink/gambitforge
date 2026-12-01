import { Chess } from 'chess.js';
import { renderToString } from 'react-dom/server';
import { Rating } from 'ts-fsrs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import {
  OPENINGS_REGISTRY,
  OPENING_FAMILIES,
} from './data/openingsRegistry';
import { QG_ALL_DECISION_IDS } from './data/queensGambitRepertoire';
import {
  DEFAULT_START_FEN,
  normalizeToSixFieldFen,
  safeCreateChess,
} from './engine/chessUtils';
import { getLegalDests, getTurnColorFromFen } from './engine/openingGraph';
import { gradeNodeWithFsrs } from './engine/progressStore';
import type { ProgressMap } from './types/opening';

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

  it('renders <App /> cleanly with empty localStorage and DesktopSidebar', () => {
    const html = renderToString(<App />);
    expect(html).toContain('GambitForge');
    expect(html).toContain('Тренировка');
    expect(html).toContain('Ветки');
    expect(html).toContain('Спарринг');
    expect(html).toContain('Анализ и партии');
    expect(html).toContain('Оформление');
    expect(html).toContain('Карта');
    expect(html).toContain('v0.19.1');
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

  it('validates all 6-field FENs across all 6 registered decks and guards safeCreateChess edge cases', () => {
    for (const deck of OPENINGS_REGISTRY) {
      expect(() => new Chess(deck.rootFen)).not.toThrow();
      expect(deck.rootFen.trim().split(/\s+/)).toHaveLength(6);

      for (const node of Object.values(deck.graph)) {
        expect(() => new Chess(node.fen)).not.toThrow();
        expect(node.fen.trim().split(/\s+/)).toHaveLength(6);
      }

      for (const ctx of Object.values(deck.coldStartMap)) {
        expect(() => new Chess(ctx.preBlackFen)).not.toThrow();
        expect(() => new Chess(ctx.targetFen)).not.toThrow();
        expect(ctx.preBlackFen.trim().split(/\s+/)).toHaveLength(6);
        expect(ctx.targetFen.trim().split(/\s+/)).toHaveLength(6);
      }

      for (const branch of deck.branches) {
        const chess = new Chess();
        for (const san of branch.canonicalMoves) {
          expect(chess.move(san)).toBeTruthy();
        }
        expect(chess.fen().trim().split(/\s+/)).toHaveLength(6);
      }
    }

    // Edge cases for safeCreateChess / normalizeToSixFieldFen / getTurnColorFromFen / getLegalDests
    expect(normalizeToSixFieldFen('')).toBe(DEFAULT_START_FEN);
    expect(normalizeToSixFieldFen(undefined)).toBe(DEFAULT_START_FEN);
    expect(
      normalizeToSixFieldFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -')
    ).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');

    expect(() => safeCreateChess('')).not.toThrow();
    expect(() => safeCreateChess(undefined)).not.toThrow();
    expect(() => safeCreateChess('not-a-valid-fen')).not.toThrow();
    expect(() => getTurnColorFromFen('')).not.toThrow();
    expect(() => getTurnColorFromFen('invalid fen')).not.toThrow();
    expect(() => getLegalDests('')).not.toThrow();
    expect(getTurnColorFromFen('')).toBe('white');
    expect(getLegalDests('').size).toBe(10);
  });

  it('renders <App /> cleanly with 85+ learned Queen’s Gambit nodes and active plan_check/sleep-locked state', () => {
    const past = new Date(Date.now() - 3 * 86_400_000);
    let progress: ProgressMap = {};
    for (const id of QG_ALL_DECISION_IDS.slice(0, 86)) {
      progress = gradeNodeWithFsrs(progress, id, Rating.Good, 1800, past).nextProgress;
    }

    const storage = createMemoryStorage({
      gambitforge_qg_v2: JSON.stringify(progress),
      gambitforge_profile_v1: JSON.stringify({
        updatedAt: new Date().toISOString(),
        dailyGoal: 15,
        dailyNewLimit: 6,
        enabledOpeningIds: ['queens-gambit'],
        notes: {},
        dailyStats: {},
        blitzBestScore: 600,
        planQuizHistory: {},
        linkedAccounts: {},
      }),
    });

    (globalThis as unknown as { window: { localStorage: Storage } }).window = {
      localStorage: storage,
    };

    const html = renderToString(<App />);
    expect(html).toContain('GambitForge');
    expect(html).toContain('Тренировка');
  });
});
