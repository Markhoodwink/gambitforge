import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Brain,
  Crown,
  Database,
  Download,
  LogOut,
  Map as MapIcon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Swords,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_VERSION_SHORT } from '../data/appChangelog';
import {
  BOARD_THEMES,
  PIECE_THEMES,
  SITE_THEMES,
  type BoardTheme,
  type PieceThemeId,
  type SiteTheme,
} from '../engine/themeStore';
import type { AuthSession, SyncStatus } from '../engine/syncClient';
import type { AnalyticsSection, AppViewMode } from '../types/opening';

const SIDEBAR_COLLAPSED_KEY = 'gambitforge_sidebar_collapsed_v1';

function loadSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

const ANALYTICS_SUB_ITEMS: Array<{
  id: AnalyticsSection;
  label: string;
  icon: typeof Search;
}> = [
  { id: 'review', label: 'Разбор партии', icon: Search },
  { id: 'analytics', label: 'Анализ профиля', icon: BarChart3 },
  { id: 'leaks', label: 'Пробоины', icon: ShieldAlert },
  { id: 'heatmap', label: 'Тепловая карта', icon: MapIcon },
  { id: 'stats', label: 'Статистика', icon: Activity },
];

export interface DesktopSidebarProps {
  viewMode: AppViewMode;
  onSelectViewMode: (mode: AppViewMode) => void;
  analyticsSection: AnalyticsSection;
  onSelectAnalyticsSection: (section: AnalyticsSection) => void;
  dueNowCount: number;
  learnedCount: number;
  totalCount: number;
  masteryPct: number;
  hasUnseenUpdate: boolean;
  onOpenWhatsNew: () => void;
  muted: boolean;
  onToggleMuted: () => void;
  siteTheme: SiteTheme;
  onSelectSiteTheme: (theme: SiteTheme) => void;
  boardTheme: BoardTheme;
  onSelectBoardTheme: (theme: BoardTheme) => void;
  pieceTheme: PieceThemeId;
  onSelectPieceTheme: (theme: PieceThemeId) => void;
  hasProgress: boolean;
  onExportJson: () => void;
  onTriggerImportJson: () => void;
  onClearProgress: () => void;
  canInstallPwa: boolean;
  isStandalonePwa: boolean;
  onPromptInstallPwa: () => void;
  authSession: AuthSession | null;
  syncStatus: SyncStatus;
  lastSyncedLabel: string;
  onOpenAuthModal: () => void;
  onSyncNow: () => void;
  onLogout: () => void;
}

function syncDotClasses(status: SyncStatus): string {
  if (status === 'synced') return 'bg-[var(--success)]';
  if (status === 'syncing') return 'bg-[var(--warning)] animate-pulse';
  if (status === 'offline' || status === 'error') return 'bg-[var(--danger)]';
  return 'bg-[var(--text-muted)]/50';
}

function syncLabelRussian(status: SyncStatus): string {
  if (status === 'synced') return 'Синхронизировано';
  if (status === 'syncing') return 'Сохранение...';
  if (status === 'offline') return 'Офлайн';
  if (status === 'error') return 'Ошибка синхронизации';
  return 'Гость';
}

export function DesktopSidebar({
  viewMode,
  onSelectViewMode,
  analyticsSection,
  onSelectAnalyticsSection,
  dueNowCount,
  learnedCount,
  totalCount,
  masteryPct,
  hasUnseenUpdate,
  onOpenWhatsNew,
  muted,
  onToggleMuted,
  siteTheme,
  onSelectSiteTheme,
  boardTheme,
  onSelectBoardTheme,
  pieceTheme,
  onSelectPieceTheme,
  hasProgress,
  onExportJson,
  onTriggerImportJson,
  onClearProgress,
  canInstallPwa,
  isStandalonePwa,
  onPromptInstallPwa,
  authSession,
  syncStatus,
  lastSyncedLabel,
  onOpenAuthModal,
  onSyncNow,
  onLogout,
}: DesktopSidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    loadSidebarCollapsed()
  );
  const [openPopover, setOpenPopover] = useState<
    'appearance' | 'data' | 'account' | null
  >(null);
  const sidebarRef = useRef<HTMLElement | null>(null);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      saveSidebarCollapsed(next);
      return next;
    });
  };

  useEffect(() => {
    if (!openPopover) return;
    const onOutside = (e: MouseEvent) => {
      if (
        sidebarRef.current &&
        !sidebarRef.current.contains(e.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [openPopover]);

  const isAnalyticsActive = viewMode === 'map';

  return (
    <aside
      ref={sidebarRef}
      aria-label="Боковая навигация"
      className={`relative z-30 hidden h-dvh shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-deep)] transition-[width] duration-200 lg:flex ${
        collapsed ? 'w-[68px]' : 'w-[210px]'
      }`}
    >
      {/* Шапка: Логотип + версия + кнопка сворачивания */}
      <div
        className={`flex shrink-0 items-center border-b border-[var(--border-subtle)] px-3 py-3 ${
          collapsed ? 'flex-col gap-2' : 'justify-between gap-2'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectViewMode('train')}
            title="GambitForge"
            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]"
          >
            <Crown className="h-4 w-4" />
            {collapsed && hasUnseenUpdate && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[var(--accent)] ring-2 ring-[var(--bg-deep)]"
              />
            )}
          </button>

          {!collapsed && (
            <div className="min-w-0">
              <div className="font-serif-title truncate text-sm font-bold tracking-tight text-[var(--text-primary)]">
                GambitForge
              </div>
              <button
                type="button"
                onClick={onOpenWhatsNew}
                title="Что нового"
                className="mt-0.5 inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-[var(--accent)] transition hover:border-[var(--accent-border)]"
              >
                <span>{APP_VERSION_SHORT}</span>
                {hasUnseenUpdate && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                  />
                )}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleCollapsed}
          title={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
          aria-label={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Основная навигация */}
      <nav
        aria-label="Основные разделы (десктоп)"
        className="flex-1 space-y-1 overflow-y-auto px-2 py-3"
      >
        {/* Тренировка */}
        <button
          type="button"
          onClick={() => onSelectViewMode('train')}
          title={collapsed ? 'Тренировка' : undefined}
          className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-xs font-semibold transition ${
            collapsed ? 'justify-center' : 'justify-between'
          } ${
            viewMode === 'train'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <Brain className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Тренировка</span>}
          </span>
          {dueNowCount > 0 &&
            (collapsed ? (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--accent)]" />
            ) : (
              <span className="shrink-0 rounded-full bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-[var(--accent-contrast)]">
                {dueNowCount}
              </span>
            ))}
        </button>

        {/* Ветки */}
        <button
          type="button"
          onClick={() => onSelectViewMode('explore')}
          title={collapsed ? 'Ветки' : undefined}
          className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-xs font-semibold transition ${
            collapsed ? 'justify-center' : ''
          } ${
            viewMode === 'explore'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BookOpen className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">Ветки</span>}
        </button>

        {/* Спарринг */}
        <button
          type="button"
          onClick={() => onSelectViewMode('sparring')}
          title={collapsed ? 'Спарринг' : undefined}
          className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-xs font-semibold transition ${
            collapsed ? 'justify-center' : ''
          } ${
            viewMode === 'sparring'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Swords className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">Спарринг</span>}
        </button>

        {/* Анализ и партии + подпункты */}
        <div>
          <button
            type="button"
            onClick={() => onSelectViewMode('map')}
            title={collapsed ? 'Анализ и партии' : undefined}
            className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-xs font-semibold transition ${
              collapsed ? 'justify-center' : ''
            } ${
              isAnalyticsActive
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BarChart3 className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Анализ и партии</span>}
          </button>

          {isAnalyticsActive && (
            <div
              className={`mt-1 space-y-0.5 ${
                collapsed
                  ? 'flex flex-col items-center border-t border-[var(--border-subtle)] pt-1.5'
                  : 'ml-3.5 border-l border-[var(--border-subtle)] pl-2.5'
              }`}
            >
              {ANALYTICS_SUB_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = analyticsSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectAnalyticsSection(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] font-medium transition ${
                      collapsed ? 'justify-center' : ''
                    } ${
                      active
                        ? 'bg-[var(--bg-surface-2)] font-semibold text-[var(--accent)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {!collapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      {/* Нижняя панель утилит */}
      <div className="shrink-0 space-y-1 border-t border-[var(--border-subtle)] p-2">
        {/* Прогресс репертуара */}
        <div
          title={`Освоено ${learnedCount} из ${totalCount} (${masteryPct}%)`}
          className={`rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
            collapsed ? 'flex flex-col items-center p-1.5' : 'px-2.5 py-2'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
              {!collapsed && <span>Освоено</span>}
            </span>
            {!collapsed && (
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                <strong className="font-semibold text-[var(--text-primary)]">
                  {learnedCount}
                </strong>
                /{totalCount}
              </span>
            )}
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
            <div
              className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
              style={{ width: `${masteryPct}%` }}
            />
          </div>
        </div>

        {/* Звук */}
        <button
          type="button"
          onClick={onToggleMuted}
          title={muted ? 'Включить звук' : 'Выключить звук'}
          aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          {muted ? (
            <VolumeX className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <Volume2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          )}
          {!collapsed && (
            <span className="truncate">
              {muted ? 'Звук выкл.' : 'Звук вкл.'}
            </span>
          )}
        </button>

        {/* Оформление */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenPopover((p) => (p === 'appearance' ? null : 'appearance'))
            }
            title="Оформление: тема сайта, доска и фигуры"
            aria-label="Оформление"
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
              collapsed ? 'justify-center' : ''
            } ${
              openPopover === 'appearance'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Palette className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Оформление</span>}
          </button>

          {openPopover === 'appearance' && (
            <div className="absolute bottom-0 left-full z-50 ml-2 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-2xl shadow-black/50">
              <div className="px-1 pb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Тема сайта
              </div>
              <div className="mb-3 grid grid-cols-3 gap-1.5">
                {SITE_THEMES.map((theme) => {
                  const active = siteTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onSelectSiteTheme(theme.id)}
                      className={`flex flex-col items-center gap-1 rounded-lg border px-1.5 py-2 text-center text-[10px] font-medium transition ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        {theme.dots.map((dot, idx) => (
                          <span
                            key={idx}
                            className="h-2.5 w-2.5 rounded-full ring-1 ring-black/25"
                            style={{ backgroundColor: dot }}
                          />
                        ))}
                      </div>
                      <span className="leading-tight">{theme.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-[var(--border-subtle)] px-1 pt-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Тема доски
              </div>
              <div className="mb-3 grid grid-cols-5 gap-1.5">
                {BOARD_THEMES.map((theme) => {
                  const active = boardTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onSelectBoardTheme(theme.id)}
                      className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10px] font-medium transition ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="grid h-5 w-5 grid-cols-2 overflow-hidden rounded-sm ring-1 ring-black/30">
                        <span style={{ backgroundColor: theme.lightHex }} />
                        <span style={{ backgroundColor: theme.darkHex }} />
                        <span style={{ backgroundColor: theme.darkHex }} />
                        <span style={{ backgroundColor: theme.lightHex }} />
                      </div>
                      <span className="max-w-full truncate leading-tight">
                        {theme.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-[var(--border-subtle)] px-1 pt-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Стиль фигур
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PIECE_THEMES.map((pt) => {
                  const active = pieceTheme === pt.id;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => onSelectPieceTheme(pt.id)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">
                        {pt.label}
                      </div>
                      <div className="mt-0.5 text-[10px] opacity-75">
                        {pt.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Данные / резервная копия */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenPopover((p) => (p === 'data' ? null : 'data'))
            }
            title="Данные и резервные копии"
            aria-label="Данные"
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
              collapsed ? 'justify-center' : ''
            } ${
              openPopover === 'data'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Database className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Данные</span>}
          </button>

          {openPopover === 'data' && (
            <div className="absolute bottom-0 left-full z-50 ml-2 w-60 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-2xl shadow-black/50">
              <button
                type="button"
                onClick={() => {
                  onExportJson();
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-2)]"
              >
                <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                Экспорт JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  onTriggerImportJson();
                  setOpenPopover(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-2)]"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--success)]" />
                Импорт JSON
              </button>
              {hasProgress && (
                <button
                  type="button"
                  onClick={() => {
                    onClearProgress();
                    setOpenPopover(null);
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-[var(--border-subtle)] px-2.5 py-2 pt-2.5 text-left text-xs text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Сбросить прогресс
                </button>
              )}
              {!isStandalonePwa && canInstallPwa && (
                <button
                  type="button"
                  onClick={() => {
                    onPromptInstallPwa();
                    setOpenPopover(null);
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 py-2 text-left text-xs font-semibold text-[var(--accent)]"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Установить приложение
                </button>
              )}
            </div>
          )}
        </div>

        {/* Аккаунт */}
        {!authSession ? (
          <button
            type="button"
            onClick={onOpenAuthModal}
            title="Войти в аккаунт"
            className={`flex w-full items-center gap-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-2 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <User className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="truncate">Войти</span>}
          </button>
        ) : (
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenPopover((p) => (p === 'account' ? null : 'account'))
              }
              title={`@${authSession.username} · ${syncLabelRussian(syncStatus)}`}
              className={`flex w-full items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] ${
                collapsed ? 'justify-center' : ''
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${syncDotClasses(
                  syncStatus
                )}`}
              />
              {!collapsed && (
                <span className="truncate font-mono">
                  @{authSession.username}
                </span>
              )}
            </button>

            {openPopover === 'account' && (
              <div className="absolute bottom-0 left-full z-50 ml-2 w-60 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-2xl shadow-black/50">
                <div className="rounded-lg bg-[var(--bg-deep)] px-3 py-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <span
                      className={`h-2 w-2 rounded-full ${syncDotClasses(
                        syncStatus
                      )}`}
                    />
                    <span>{syncLabelRussian(syncStatus)}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    @{authSession.username} · {lastSyncedLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    onSyncNow();
                  }}
                  className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-2)]"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[var(--info)]" />
                  Синхронизировать сейчас
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    onLogout();
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-[var(--border-subtle)] px-3 py-2 pt-2.5 text-left text-xs text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Выйти из аккаунта
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
