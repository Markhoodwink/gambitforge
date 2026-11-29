import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BOARD_THEMES,
  loadBoardTheme,
  saveBoardTheme,
  type BoardTheme,
} from './boardTheme';
import {
  SITE_THEMES,
  loadSiteTheme,
  saveSiteTheme,
  type SiteTheme,
} from './siteTheme';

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
});
