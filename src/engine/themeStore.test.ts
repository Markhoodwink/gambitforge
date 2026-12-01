import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOARD_THEMES,
  PIECE_THEMES,
  SITE_THEMES,
  loadBoardTheme,
  loadPieceTheme,
  loadSiteTheme,
  saveBoardTheme,
  savePieceTheme,
  saveSiteTheme,
  type BoardTheme,
  type PieceThemeId,
  type SiteTheme,
} from './themeStore';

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

describe('siteTheme & boardTheme persistence and independence', () => {
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: memoryStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns curated theme metadata', () => {
    expect(SITE_THEMES).toHaveLength(3);
    expect(SITE_THEMES.map((t) => t.id)).toEqual([
      'atelier',
      'oxford',
      'oxford-dark',
    ]);
    for (const theme of SITE_THEMES) {
      expect(theme.dots).toHaveLength(3);
    }

    expect(BOARD_THEMES).toHaveLength(5);
    expect(BOARD_THEMES.map((t) => t.id)).toEqual([
      'walnut',
      'tournament',
      'obsidian',
      'oxford',
      'khaki',
    ]);
  });

  it('defaults to atelier and walnut when storage is empty or window is absent', () => {
    expect(loadSiteTheme()).toBe('atelier');
    expect(loadBoardTheme()).toBe('walnut');

    vi.unstubAllGlobals();
    expect(loadSiteTheme()).toBe('atelier');
    expect(loadBoardTheme()).toBe('walnut');
  });

  it('persists and restores every valid site theme', () => {
    const siteThemes: SiteTheme[] = ['atelier', 'oxford', 'oxford-dark'];
    for (const theme of siteThemes) {
      saveSiteTheme(theme);
      expect(memoryStorage.getItem('gambitforge_site_theme_v1')).toBe(theme);
      expect(loadSiteTheme()).toBe(theme);
    }
  });

  it('persists and restores every valid board theme', () => {
    const boardThemes: BoardTheme[] = [
      'walnut',
      'tournament',
      'obsidian',
      'oxford',
      'khaki',
    ];
    for (const theme of boardThemes) {
      saveBoardTheme(theme);
      expect(memoryStorage.getItem('gambitforge_board_theme_v1')).toBe(theme);
      expect(loadBoardTheme()).toBe(theme);
    }
  });

  it('falls back to defaults on invalid stored values', () => {
    memoryStorage.setItem('gambitforge_site_theme_v1', 'neon-cyberpunk');
    memoryStorage.setItem('gambitforge_board_theme_v1', 'marble-invalid');

    expect(loadSiteTheme()).toBe('atelier');
    expect(loadBoardTheme()).toBe('walnut');
  });

  it('keeps siteTheme and boardTheme completely independent', () => {
    saveSiteTheme('oxford');
    saveBoardTheme('khaki');
    expect(loadSiteTheme()).toBe('oxford');
    expect(loadBoardTheme()).toBe('khaki');

    saveSiteTheme('oxford-dark');
    expect(loadBoardTheme()).toBe('khaki');

    saveBoardTheme('tournament');
    expect(loadSiteTheme()).toBe('oxford-dark');
    expect(loadBoardTheme()).toBe('tournament');
  });

  it('supports PieceThemeId (neo default, classic toggle, persistence, and invalid fallback)', () => {
    expect(PIECE_THEMES.map((t) => t.id)).toEqual(['neo', 'classic']);
    expect(loadPieceTheme()).toBe('neo');

    const pieceThemes: PieceThemeId[] = ['neo', 'classic'];
    for (const pt of pieceThemes) {
      savePieceTheme(pt);
      expect(memoryStorage.getItem('gambitforge_piece_theme_v1')).toBe(pt);
      expect(loadPieceTheme()).toBe(pt);
    }

    memoryStorage.setItem('gambitforge_piece_theme_v1', 'invalid-style');
    expect(loadPieceTheme()).toBe('neo');

    vi.unstubAllGlobals();
    expect(loadPieceTheme()).toBe('neo');
  });

  it('defines and references all 12 Neo piece SVGs in CSS', () => {
    const pieceCodes = [
      'wK',
      'wQ',
      'wR',
      'wB',
      'wN',
      'wP',
      'bK',
      'bQ',
      'bR',
      'bB',
      'bN',
      'bP',
    ];
    const cssText = readFileSync(resolve(__dirname, '../index.css'), 'utf-8');

    for (const code of pieceCodes) {
      const svgPath = resolve(__dirname, `../assets/pieces/neo/${code}.svg`);
      const svg = readFileSync(svgPath, 'utf-8');
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
      expect(cssText).toContain(`./assets/pieces/neo/${code}.svg`);
    }
  });
});
