export * from './boardTheme';
export * from './siteTheme';

export type PieceThemeId = 'neo' | 'classic';

export interface PieceThemeSpec {
  id: PieceThemeId;
  label: string;
  description: string;
}

export const PIECE_THEMES: PieceThemeSpec[] = [
  {
    id: 'neo',
    label: 'Нео (объёмные)',
    description: 'Современные объёмные фигуры',
  },
  {
    id: 'classic',
    label: 'Классика',
    description: 'Классический турнирный контур',
  },
];

const PIECE_THEME_KEY = 'gambitforge_piece_theme_v1';

export function loadPieceTheme(): PieceThemeId {
  if (typeof window === 'undefined') return 'neo';
  try {
    const raw = window.localStorage.getItem(PIECE_THEME_KEY);
    if (raw === 'classic' || raw === 'neo') {
      return raw;
    }
    return 'neo';
  } catch {
    return 'neo';
  }
}

export function savePieceTheme(theme: PieceThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PIECE_THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
