export const APP_VERSION = '0.14.0';
export const APP_VERSION_SHORT = 'v0.14';
export const SEEN_VERSION_STORAGE_KEY = 'gambitforge_seen_version_v1';

export interface ChangelogEntry {
  version: string;
  shortVersion: string;
  date: string;
  title: string;
  highlights: string[];
}

export const APP_CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.14.0',
    shortVersion: 'v0.14',
    date: '29 ноября 2026',
    title: 'Полная Сицилианская защита: Дракон, Ускоренный дракон и Тайманов',
    highlights: [
      'Добавлены 3 новые колоды за чёрных: Вариант Дракона (5 веток), Ускоренный дракон (5 веток) и Вариант Тайманова (5 веток).',
      '45 новых стратегических квизов плана с ротацией и перемешиванием вариантов.',
      'Автоматический бейдж «Колода: ...» над доской для общих начальных позиций Сицилианской.',
      'Добавлен индикатор версии в шапке и лента обновлений «Что нового».',
    ],
  },
  {
    version: '0.13.0',
    shortVersion: 'v0.13',
    date: '29 ноября 2026',
    title: 'Первые колоды за чёрных: Анти-сицилианки и Найдорф',
    highlights: [
      'Колода «Анти-сицилианки» (8 веток: Алапин, Смит-Морра, Закрытая, Гран-При, Боулер, 2. f4, Фланговый гамбит и Снайдер).',
      'Колода «Вариант Найдорфа» (6 веток: Английская, Классическая, Московский, Созин–Фишер, 6. Bg5, 3. c3).',
      'Группировка дебютов по цветам (♔ Белыми / ♚ Чёрными) во всех режимах.',
    ],
  },
  {
    version: '0.12.0',
    shortVersion: 'v0.12',
    date: '29 ноября 2026',
    title: 'Фундамент мульти-дебютов и игра за оба цвета',
    highlights: [
      'Архитектура колод (как в Anki): можно включать и отключать отдельные дебюты в общем миксе.',
      'Цветонезависимый движок тренировок, блица, спарринга, анализа партий Lichess/Chess.com и оценки Stockfish.',
    ],
  },
  {
    version: '0.11.0',
    shortVersion: 'v0.11',
    date: '28 ноября 2026',
    title: 'Умный FSRS-планировщик, расписание памяти и квизы планов',
    highlights: [
      'Сохранение активной сессии при переключении вкладок и перезапуске PWA.',
      'Прозрачный календарь памяти FSRS и 3 вопроса плана на каждую ветку.',
    ],
  },
];

export function loadSeenAppVersion(): string | null {
  try {
    return window.localStorage.getItem(SEEN_VERSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveSeenAppVersion(version: string): void {
  try {
    window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, version);
  } catch {
    // ignore storage errors
  }
}
