import { useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Download,
  Flame,
  Gamepad2,
  Lock,
  Map as MapIcon,
  Upload,
} from 'lucide-react';
import { ActivityStatsView } from './ActivityStatsView';
import { GameLeaksView } from './GameLeaksView';
import { OpeningFamilyFilterBar } from './OpeningFamilyFilterBar';
import {
  getAllBranches,
  getAllDecisionIds,
  getNodeById,
  resolveFilterOpeningIds,
} from '../data/openingsRegistry';
import {
  formatIntervalRussian,
  formatLatencySeconds,
} from '../engine/cognitiveEngine';
import { normalizeFen } from '../engine/openingGraph';
import {
  exportProgressJson,
  importProgressJson,
} from '../engine/progressBackup';
import { saveProgress } from '../engine/progressStore';
import type {
  AnalyticsSection,
  ExternalPlatform,
  FsrsStatus,
  OpeningFilterValue,
  ProgressMap,
  UserProfile,
} from '../types/opening';

export interface MasteryMapViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onSaveLinkedAccount: (platform: ExternalPlatform, username: string) => void;
  onChangeDailyGoal: (goal: number) => void;
  onJumpToBranchPly: (branchId: string, plyCount: number) => void;
  onStartWeakSpotDrill: (weakNodeIds: string[]) => void;
  activeSection?: AnalyticsSection;
  onChangeSection?: (section: AnalyticsSection) => void;
}

interface BranchCell {
  nodeId: string;
  moveNumber: number;
  san: string;
  plyCount: number;
  status: FsrsStatus;
  hasWarning: boolean;
  isDueNow: boolean;
  isLocked: boolean;
  tooltip: string;
}

function getBranchCells(
  branchId: string,
  progress: ProgressMap,
  now: Date
): BranchCell[] {
  const branch = getAllBranches().find((b) => b.id === branchId);
  if (!branch) return [];

  const playerTurn = branch.playerColor === 'black' ? 'b' : 'w';
  const nowMs = now.getTime();
  const chess = new Chess();
  const cells: BranchCell[] = [];

  for (let i = 0; i < branch.canonicalMoves.length; i += 1) {
    const san = branch.canonicalMoves[i];
    if (chess.turn() === playerTurn) {
      const nodeId = normalizeFen(chess.fen());
      const node = getNodeById(nodeId);
      if (node?.expectedMove) {
        const rec = progress[nodeId];
        const status: FsrsStatus = rec?.status ?? 'new';
        const hasWarning =
          Boolean(rec) && (rec.lapses >= 2 || rec.avgLatencyMs > 12000);
        const dueMs = rec && rec.attempts > 0 ? new Date(rec.card.due).getTime() : 0;
        const isDueNow = Boolean(rec) && rec.attempts > 0 && dueMs <= nowMs;
        const isLocked = Boolean(rec) && rec.attempts > 0 && dueMs > nowMs;

        let statusText = 'Новая';
        if (rec && rec.attempts > 0) {
          const intervalText = formatIntervalRussian(rec.card.due, now);
          if (isDueNow) {
            statusText = 'Доступно сейчас';
          } else if (status === 'mastered') {
            statusText = `Закреплено · ${intervalText}`;
          } else {
            statusText = `🔒 На консолидации — ${intervalText}`;
          }
          statusText += ` | Стабильность: ${rec.card.stability.toFixed(1)} дн. · Ошибок: ${rec.lapses}`;
        }

        cells.push({
          nodeId,
          moveNumber: chess.moveNumber(),
          san: node.expectedMove.san,
          plyCount: i,
          status,
          hasWarning,
          isDueNow,
          isLocked,
          tooltip: `Ход ${chess.moveNumber()}. ${node.expectedMove.san} — ${statusText}`,
        });
      }
    }
    chess.move(san);
  }
  return cells;
}

function cellClasses(status: FsrsStatus): string {
  if (status === 'mastered') {
    return 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)] hover:brightness-95';
  }
  if (status === 'review') {
    return 'border-[var(--info-border)] bg-[var(--info-soft)] text-[var(--info)] hover:brightness-95';
  }
  if (status === 'learning') {
    return 'border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning)] hover:brightness-95';
  }
  return 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-primary)] hover:border-[var(--border-strong)]';
}

export function MasteryMapView({
  progress,
  onProgressChange,
  profile,
  onSaveLinkedAccount,
  onChangeDailyGoal,
  onJumpToBranchPly,
  onStartWeakSpotDrill,
  activeSection,
  onChangeSection,
}: MasteryMapViewProps) {
  const [localSubTab, setLocalSubTab] = useState<'heatmap' | 'games' | 'stats'>(
    'heatmap'
  );
  const subTab: 'heatmap' | 'games' | 'stats' = activeSection
    ? activeSection === 'heatmap'
      ? 'heatmap'
      : activeSection === 'stats'
        ? 'stats'
        : 'games'
    : localSubTab;
  const setSubTab = (tab: 'heatmap' | 'games' | 'stats') => {
    setLocalSubTab(tab);
    if (onChangeSection) {
      if (tab === 'heatmap') onChangeSection('heatmap');
      else if (tab === 'stats') onChangeSection('stats');
      else onChangeSection('analytics');
    }
  };
  const gamesSubTabProp: 'analytics' | 'review' | 'leaks' | undefined =
    activeSection === 'review' ||
    activeSection === 'analytics' ||
    activeSection === 'leaks'
      ? activeSection
      : undefined;
  const [openingFilter, setOpeningFilter] = useState<OpeningFilterValue>({
    kind: 'all',
  });
  const [nowSnapshot] = useState<Date>(() => new Date());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const scopeOpeningIds = useMemo(
    () => resolveFilterOpeningIds(openingFilter),
    [openingFilter]
  );
  const visibleBranches = useMemo(
    () => getAllBranches(scopeOpeningIds),
    [scopeOpeningIds]
  );
  const visibleDecisionIds = useMemo(
    () => getAllDecisionIds(scopeOpeningIds),
    [scopeOpeningIds]
  );

  const weakSpots = useMemo(() => {
    return visibleDecisionIds
      .map((id) => {
        const rec = progress[id];
        const node = getNodeById(id);
        const riskScore =
          (rec?.lapses ?? 0) * 10000 +
          (rec?.avgLatencyMs ?? 0) +
          (rec?.status === 'learning' ? 1500 : 0);
        return { id, rec, node, riskScore };
      })
      .filter(
        (item) =>
          item.rec &&
          (item.rec.lapses > 0 ||
            item.rec.avgLatencyMs > 6000 ||
            item.rec.status === 'learning')
      )
      .sort((a, b) => b.riskScore - a.riskScore)
      .slice(0, 5);
  }, [progress, visibleDecisionIds]);

  const handleExport = () => {
    const json = exportProgressJson(progress);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gambitforge-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupNotice({ kind: 'ok', text: 'Резервная копия прогресса скачана.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const text = await file.text();
    const res = importProgressJson(text);
    if (!res.ok) {
      setBackupNotice({ kind: 'err', text: res.error });
      return;
    }

    saveProgress(res.progress);
    onProgressChange(res.progress);
    setBackupNotice({
      kind: 'ok',
      text: `Импортировано карточек: ${res.count}.`,
    });
  };

  const isReviewMode = activeSection === 'review';

  return (
    <div
      className={`flex flex-col gap-4 lg:gap-0 ${
        isReviewMode
          ? 'lg:h-full lg:overflow-hidden'
          : 'lg:h-full lg:overflow-y-auto lg:px-6 lg:py-5'
      }`}
    >
      <div
        className={
          isReviewMode
            ? 'lg:h-full lg:overflow-hidden'
            : 'lg:mx-auto lg:w-full lg:max-w-[1400px]'
        }
      >
        {/* Подвкладки внутри «Карта» на мобильных */}
        <div className="mb-4 flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:w-fit lg:hidden">
        <button
          type="button"
          onClick={() => setSubTab('heatmap')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'heatmap'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" />
          Тепловая карта
        </button>
        <button
          type="button"
          onClick={() => setSubTab('games')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'games'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Gamepad2 className="h-3.5 w-3.5" />
          Мои партии
        </button>
        <button
          type="button"
          onClick={() => setSubTab('stats')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'stats'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          Статистика и серия
        </button>
      </div>

      {subTab === 'games' ? (
        <GameLeaksView
          progress={progress}
          onProgressChange={onProgressChange}
          profile={profile}
          onSaveLinkedAccount={onSaveLinkedAccount}
          onJumpToBranchPly={onJumpToBranchPly}
          activeSubTab={gamesSubTabProp}
          onChangeSubTab={(tab) => onChangeSection?.(tab)}
        />
      ) : subTab === 'stats' ? (
        <ActivityStatsView
          profile={profile}
          progress={progress}
          onChangeDailyGoal={onChangeDailyGoal}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Тепловая карта по веткам и ходам */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <MapIcon className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
                    Карта знаний по веткам (ходы 3–10)
                  </h2>
                </div>
                <OpeningFamilyFilterBar
                  value={openingFilter}
                  onChange={setOpeningFilter}
                  compact
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--bg-surface-2)] ring-1 ring-[var(--border-strong)]" />
                  Новая
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--warning-dot)]" />
                  Изучается
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--info-dot)]" />
                  На повторении
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--success-dot)]" />
                  Закреплено
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--danger-dot)]" />
                  Риск / медленно
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {visibleBranches.map((branch) => {
                const cells = getBranchCells(branch.id, progress, nowSnapshot);
                return (
                  <div
                    key={branch.id}
                    className="flex flex-col gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 lg:w-72">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            branch.tier === 1
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : branch.tier === 2
                                ? 'bg-[var(--info-soft)] text-[var(--info)]'
                                : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          }`}
                        >
                          Ступень {branch.tier}
                        </span>
                        <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                          {branch.eco}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--accent)]">
                          ~{branch.poolShare}%
                        </span>
                        <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          {branch.playerColor === 'white' ? '♔ Белые' : '♚ Чёрные'}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {branch.shortName}
                      </div>
                    </div>

                    <div className="overflow-x-auto pb-0.5">
                      <div className="flex min-w-max flex-nowrap gap-1.5 sm:grid sm:min-w-0 sm:grid-cols-8">
                        {cells.map((cell) => (
                          <button
                            key={cell.nodeId}
                            type="button"
                            onClick={() =>
                              onJumpToBranchPly(branch.id, cell.plyCount)
                            }
                            title={cell.tooltip}
                            className={`relative flex min-w-[46px] flex-col items-center justify-center rounded-md border px-2 py-1.5 font-mono text-[11px] font-semibold transition sm:min-w-0 ${cellClasses(
                              cell.status
                            )} ${
                              cell.isDueNow
                                ? 'ring-2 ring-[var(--accent-border)]'
                                : ''
                            }`}
                          >
                            <span className="text-[9px] opacity-85">
                              {cell.moveNumber}.
                            </span>
                            <span>{cell.san}</span>
                            {cell.isLocked && (
                              <Lock className="absolute top-1 left-1 h-2.5 w-2.5 opacity-80" />
                            )}
                            {cell.hasWarning && (
                              <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[var(--danger-dot)] ring-2 ring-[var(--bg-deep)]" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Слабые места */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-[var(--danger)]" />
                  <h2 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
                    Слабые места
                  </h2>
                </div>

                {weakSpots.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartWeakSpotDrill(weakSpots.map((w) => w.id))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90"
                  >
                    Отработать слабые места
                  </button>
                )}
              </div>

              {weakSpots.length === 0 ? (
                <p className="text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
                  Пока нет проблемных позиций — пройдите сессию в «Умной
                  тренировке» или «Спарринге», чтобы алгоритм выявил уязвимые ходы.
                </p>
              ) : (
                <div className="space-y-2">
                  {weakSpots.map(({ id, rec, node }) => (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {node?.conceptTitle ?? node?.branchName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {node?.branchName} · Ход {node?.moveNumber}.{' '}
                          <span className="font-mono text-[var(--success)]">
                            {node?.expectedMove?.san}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono text-[11px]">
                        <div className="text-[var(--danger)]">
                          Ошибок: {rec?.lapses ?? 0}
                        </div>
                        <div className="text-[var(--text-muted)]">
                          {formatLatencySeconds(rec?.avgLatencyMs ?? 0)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Резервное копирование JSON */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
              <h2 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
                Резервная копия прогресса (JSON)
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
                Экспортируйте память FSRS в файл, чтобы перенести прогресс между
                компьютером и телефоном.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-border)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Экспорт JSON
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
                >
                  <Upload className="h-3.5 w-3.5 text-[var(--success)]" />
                  Импорт JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              {backupNotice && (
                <div
                  className={`mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs ${
                    backupNotice.kind === 'ok'
                      ? 'bg-[var(--success-soft)] text-[var(--success)]'
                      : 'bg-[var(--danger-soft)] text-[var(--danger)]'
                  }`}
                >
                  {backupNotice.kind === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" />
                  )}
                  {backupNotice.text}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
