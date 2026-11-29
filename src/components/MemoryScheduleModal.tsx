import { useMemo } from 'react';
import { Calendar, Clock, Lock, ShieldCheck, X } from 'lucide-react';
import {
  QG_BRANCHES,
  QG_COLD_START_MAP,
} from '../data/queensGambitRepertoire';
import {
  getAverageRetrievabilityPct,
  getCardRetrievability,
} from '../engine/progressStore';
import {
  formatScheduleDayLabel,
  startOfLocalDay,
  type ScheduleSummary,
} from '../engine/sessionQueue';
import type { ProgressMap } from '../types/opening';

export interface MemoryScheduleModalProps {
  open: boolean;
  onClose: () => void;
  progress: ProgressMap;
  nodeIds: string[];
  scheduleSummary: ScheduleSummary;
  scopeLabel: string;
  nowMs: number;
}

function formatCountdownShort(msRemaining: number): string {
  const totalMin = Math.max(1, Math.round(msRemaining / 60000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins}м`;
  return `${hours}ч ${mins}м`;
}

export function MemoryScheduleModal({
  open,
  onClose,
  progress,
  nodeIds,
  scheduleSummary,
  scopeLabel,
  nowMs,
}: MemoryScheduleModalProps) {
  const stats = useMemo(() => {
    if (!open) {
      return {
        avgRetrievabilityPct: 0,
        unlocksTomorrowCount: 0,
        msUntilNext: null as number | null,
        upcoming5: [] as Array<{
          nodeId: string;
          branchName: string;
          moveNumber: number;
          dueLabel: string;
          strengthPct: number;
          stabilityLabel: string;
        }>,
      };
    }

    const now = new Date(nowMs);
    const startTodayMs = startOfLocalDay(now).getTime();

    const avgRetrievabilityPct = getAverageRetrievabilityPct(
      progress,
      nodeIds,
      now
    );

    const branchById = new Map(QG_BRANCHES.map((b) => [b.id, b.shortName]));
    const lockedItems: Array<{
      nodeId: string;
      dueMs: number;
      dueIso: string;
      branchName: string;
      moveNumber: number;
      strengthPct: number;
      stabilityLabel: string;
    }> = [];

    let unlocksTomorrowCount = 0;

    for (const id of nodeIds) {
      const rec = progress[id];
      if (!rec || rec.attempts === 0) continue;
      const dueDate = new Date(rec.card.due);
      const dueMs = dueDate.getTime();
      if (dueMs <= nowMs) continue;

      const dayDiff = Math.round(
        (startOfLocalDay(dueDate).getTime() - startTodayMs) / 86_400_000
      );
      if (dayDiff === 1) {
        unlocksTomorrowCount += 1;
      }

      const ctx = QG_COLD_START_MAP[id];
      lockedItems.push({
        nodeId: id,
        dueMs,
        dueIso: rec.card.due,
        branchName:
          (ctx ? branchById.get(ctx.branchId) ?? ctx.branchName : 'Ветка'),
        moveNumber: ctx?.moveNumber ?? 0,
        strengthPct: Math.round(getCardRetrievability(rec, now) * 100),
        stabilityLabel: rec.card.stability.toFixed(1),
      });
    }

    lockedItems.sort((a, b) => a.dueMs - b.dueMs);
    const msUntilNext =
      scheduleSummary.nextDueAt !== null
        ? Math.max(0, new Date(scheduleSummary.nextDueAt).getTime() - nowMs)
        : null;

    const upcoming5 = lockedItems.slice(0, 5).map((item) => ({
      nodeId: item.nodeId,
      branchName: item.branchName,
      moveNumber: item.moveNumber,
      dueLabel: formatScheduleDayLabel(item.dueIso, now),
      strengthPct: item.strengthPct,
      stabilityLabel: item.stabilityLabel,
    }));

    return {
      avgRetrievabilityPct,
      unlocksTomorrowCount,
      msUntilNext,
      upcoming5,
    };
  }, [open, progress, nodeIds, scheduleSummary.nextDueAt, nowMs]);

  if (!open) return null;

  const maxForecastCount = Math.max(
    1,
    ...scheduleSummary.forecast7Days.map((d) => d.count)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Расписание памяти FSRS"
        className="max-h-[88dvh] w-full overflow-y-auto rounded-t-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 pb-6 shadow-2xl shadow-black/50 sm:max-w-lg sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="font-serif-title flex items-center gap-2 text-base font-bold text-[var(--text-primary)] sm:text-lg">
              <Lock className="h-4 w-4 text-[var(--accent)]" />
              Расписание памяти (FSRS)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {scopeLabel} · на консолидации {scheduleSummary.lockedCount} поз.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть расписание"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Индекс прочности памяти */}
        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
              Индекс прочности памяти
            </span>
            <span className="font-mono text-lg font-bold text-[var(--success)]">
              {stats.avgRetrievabilityPct}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
            <div
              className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
              style={{ width: `${stats.avgRetrievabilityPct}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] leading-snug text-[var(--text-muted)]">
            Средняя вероятность безошибочно вспомнить изученные позиции прямо сейчас по модели FSRS.
          </p>
        </div>

        {/* Точное расписание разблокировок */}
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">
              Доступно сейчас
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-[var(--accent)]">
              {scheduleSummary.dueNowCount} поз.
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">
              Откроется завтра
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 font-mono">
              <span className="text-lg font-bold text-[var(--info)]">
                {stats.unlocksTomorrowCount} поз.
              </span>
              {stats.msUntilNext !== null && (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--text-muted)]">
                  <Clock className="h-2.5 w-2.5" />
                  {formatCountdownShort(stats.msUntilNext)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Прогноз на 7 дней */}
        <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Calendar className="h-3.5 w-3.5 text-[var(--info)]" />
            Прогноз разблокировок на 7 дней
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {scheduleSummary.forecast7Days.map((day) => {
              const heightPct =
                day.count > 0
                  ? Math.max(18, Math.round((day.count / maxForecastCount) * 100))
                  : 6;
              return (
                <div
                  key={day.dateKey}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                    {day.count}
                  </span>
                  <div className="flex h-11 w-full items-end justify-center rounded bg-[var(--bg-surface)] p-1">
                    <div
                      className={`w-full rounded-sm transition-all ${
                        day.count > 0
                          ? 'bg-[var(--info)]'
                          : 'bg-[var(--bg-surface-2)]'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Ближайшие 5 позиций */}
        <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3.5">
          <div className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
            Ближайшие 5 позиций к повторению
          </div>
          {stats.upcoming5.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Пока нет позиций на интервальной паузе.
            </p>
          ) : (
            <div className="space-y-1.5">
              {stats.upcoming5.map((item) => (
                <div
                  key={item.nodeId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {item.branchName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span className="font-mono">Ход {item.moveNumber}</span>
                      <span>·</span>
                      <span className="font-mono">S = {item.stabilityLabel} дн.</span>
                      <span>·</span>
                      <span>Прочность {item.strengthPct}%</span>
                    </div>
                  </div>
                  <span className="shrink-0 rounded bg-[var(--info-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--info)]">
                    {item.dueLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
