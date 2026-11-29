export type BoardTheme = 'walnut' | 'tournament' | 'obsidian';

export interface BoardThemeSpec {
  id: BoardTheme;
  label: string;
  lightHex: string;
  darkHex: string;
}

export const BOARD_THEMES: BoardThemeSpec[] = [
  { id: 'walnut', label: 'Орех', lightHex: '#e5d5bc', darkHex: '#9c7856' },
  {
    id: 'tournament',
    label: 'Турнирный',
    lightHex: '#eae9d2',
    darkHex: '#5c8259',
  },
  {
    id: 'obsidian',
    label: 'Обсидиан',
    lightHex: '#c8c4bc',
    darkHex: '#686660',
  },
];

const BOARD_THEME_KEY = 'gambitforge_board_theme_v1';

export function loadBoardTheme(): BoardTheme {
  if (typeof window === 'undefined') return 'walnut';
  try {
    const raw = window.localStorage.getItem(BOARD_THEME_KEY);
    if (raw === 'tournament' || raw === 'obsidian' || raw === 'walnut') {
      return raw;
    }
    return 'walnut';
  } catch {
    return 'walnut';
  }
}

export function saveBoardTheme(theme: BoardTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOARD_THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
