export type SiteTheme = 'atelier' | 'oxford' | 'oxford-dark';

export interface SiteThemeSpec {
  id: SiteTheme;
  label: string;
  dots: [string, string, string];
}

export const SITE_THEME_META_COLORS: Record<SiteTheme, string> = {
  atelier: '#131210',
  oxford: '#E4DED3',
  'oxford-dark': '#0B192C',
};

export const SITE_THEMES: SiteThemeSpec[] = [
  {
    id: 'atelier',
    label: 'Ателье',
    dots: ['#131210', '#d4a253', '#528c62'],
  },
  {
    id: 'oxford',
    label: 'Оксфорд',
    dots: ['#E4DED3', '#003262', '#54442E'],
  },
  {
    id: 'oxford-dark',
    label: 'Оксфорд Ночь',
    dots: ['#0B192C', '#E4DED3', '#54442E'],
  },
];

const SITE_THEME_KEY = 'gambitforge_site_theme_v1';

export function loadSiteTheme(): SiteTheme {
  if (typeof window === 'undefined') return 'atelier';
  try {
    const raw = window.localStorage.getItem(SITE_THEME_KEY);
    if (raw === 'oxford' || raw === 'oxford-dark' || raw === 'atelier') {
      return raw;
    }
    return 'atelier';
  } catch {
    return 'atelier';
  }
}

export function saveSiteTheme(theme: SiteTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SITE_THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function syncThemeColorMeta(theme: SiteTheme): void {
  if (typeof document === 'undefined') return;
  const color = SITE_THEME_META_COLORS[theme] ?? SITE_THEME_META_COLORS.atelier;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', color);
  }
}
