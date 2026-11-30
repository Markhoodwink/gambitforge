import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Flame,
  Lightbulb,
  Search,
  TrendingUp,
} from 'lucide-react';
import { RatingTrendChart } from './RatingTrendChart';
import { analyzePlayerProfile } from '../engine/profileAnalytics';
import type {
  ExternalGame,
  ExternalPlayerProfile,
  PlayerColor,
} from '../types/opening';

export interface ProfileAnalyticsViewProps {
  profileData: ExternalPlayerProfile | null;
  games: ExternalGame[] | null;
  leakGameIds?: Set<string>;
  onOpenFullReview: (game: ExternalGame) => void;
}

export function ProfileAnalyticsView({
  profileData,
  games,
  leakGameIds,
  onOpenFullReview,
}: ProfileAnalyticsViewProps) {
  const [openingColor, setOpeningColor] = useState<PlayerColor>('white');
  const [openingSort, setOpeningSort] = useState<'freq' | 'worst' | 'best'>(
    'freq'
  );
  const [selectedOpeningKey, setSelectedOpeningKey] = useState<string | null>(
    null
  );
  const [listColorFilter, setListColorFilter] = useState<'all' | PlayerColor>(
    'all'
  );
  const [listResultFilter, setListResultFilter] = useState<
    'all' | 'win' | 'loss'
  >('all');

  const report = useMemo(() => {
    if (!games || games.length === 0) return null;
    return analyzePlayerProfile(games, profileData, leakGameIds);
  }, [games, profileData, leakGameIds]);

  const displayedOpenings = useMemo(() => {
    if (!report) return [];
    const list =
      openingColor === 'white'
        ? [...report.whiteOpenings]
        : [...report.blackOpenings];
    if (openingSort === 'worst') {
      return list.sort((a, b) => a.scorePct - b.scorePct || b.games - a.games);
    }
    if (openingSort === 'best') {
      return list.sort((a, b) => b.scorePct - a.scorePct || b.games - a.games);
    }
    return list;
  }, [report, openingColor, openingSort]);

  const filteredGames = useMemo(() => {
    if (!games) return [];
    return games.filter((g) => {
      if (listColorFilter !== 'all' && (g.userColor ?? 'white') !== listColorFilter) {
        return false;
      }
      if (listResultFilter !== 'all' && g.result !== listResultFilter) {
        return false;
      }
      if (selectedOpeningKey) {
        const name = (g.openingName?.split(':')[0].split(',')[0].trim() ||
          (g.eco ? `Дебют ${g.eco}` : 'Неизвестный дебют')).toLowerCase();
        if (name !== selectedOpeningKey) return false;
      }
      return true;
    });
  }, [games, listColorFilter, listResultFilter, selectedOpeningKey]);

  if (!games || !report) {
    return (
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
        Введите свой никнейм на Lichess или Chess.com выше и нажмите{' '}
        <strong className="text-[var(--text-primary)]">
          «Загрузить и проанализировать»
        </strong>
        , чтобы увидеть полную статистику рейтингов, дебютов, причин поражений и
        детектор тильта.
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Герой-сводка: рейтинги, общий W/D/L, Белые vs Чёрные, форма */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Рейтинги и общий итог */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
              Рейтинги и баланс ({report.totalGames} игр)
            </h3>
            {report.performanceRating && (
              <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                Перф. ~{report.performanceRating}
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {report.timeControls
              .filter((tc) => tc.currentRating !== null || tc.games > 0)
              .map((tc) => (
                <div
                  key={tc.timeClass}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2"
                >
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {tc.label}
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between font-mono">
                    <span className="text-base font-bold text-[var(--text-primary)]">
                      {tc.currentRating ?? '—'}
                    </span>
                    {tc.netRatingDelta !== null && tc.netRatingDelta !== 0 && (
                      <span
                        className={`text-[11px] font-semibold ${
                          tc.netRatingDelta > 0
                            ? 'text-[var(--success)]'
                            : 'text-[var(--danger)]'
                        }`}
                      >
                        {tc.netRatingDelta > 0
                          ? `+${tc.netRatingDelta}`
                          : tc.netRatingDelta}
                      </span>
                    )}
                  </div>
                </div>
              ))}
          </div>

          <div className="mt-3">
            <div className="mb-1 flex justify-between font-mono text-[11px]">
              <span className="text-[var(--success)]">
                {report.overall.wins}W ({report.overall.winPct}%)
              </span>
              <span className="text-[var(--text-muted)]">
                {report.overall.draws}D ({report.overall.drawPct}%)
              </span>
              <span className="text-[var(--danger)]">
                {report.overall.losses}L ({report.overall.lossPct}%)
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-deep)]">
              <div
                className="bg-[var(--success-dot)]"
                style={{ width: `${report.overall.winPct}%` }}
              />
              <div
                className="bg-[var(--text-muted)]/60"
                style={{ width: `${report.overall.drawPct}%` }}
              />
              <div
                className="bg-[var(--danger-dot)]"
                style={{ width: `${report.overall.lossPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Белыми vs Чёрными */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
            Результативность по цвету
          </h3>
          <div className="mt-3 space-y-2.5">
            {[
              { label: '♔ Белыми', stats: report.white },
              { label: '♚ Чёрными', stats: report.black },
            ].map((row) => (
              <div
                key={row.label}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {row.label} ({row.stats.games})
                  </span>
                  <span className="font-mono font-bold text-[var(--accent)]">
                    {row.stats.scorePct}% очков
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[var(--text-secondary)]">
                  <span>Победы: {row.stats.winPct}%</span>
                  <span>Ничьи: {row.stats.drawPct}%</span>
                  <span>Пораж.: {row.stats.lossPct}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Последние 10 и серии */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
            Текущая форма (последние 10)
          </h3>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {report.last10.map((res, idx) => (
              <span
                key={idx}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-md font-mono text-xs font-bold ${
                  res === 'win'
                    ? 'border border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]'
                    : res === 'loss'
                      ? 'border border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'border border-[var(--border-strong)] bg-[var(--bg-deep)] text-[var(--text-secondary)]'
                }`}
              >
                {res === 'win' ? 'В' : res === 'loss' ? 'П' : 'Н'}
              </span>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">
                Макс. серия побед
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-[var(--success)]">
                {report.longestWinStreak}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">
                Макс. серия поражений
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-[var(--danger)]">
                {report.longestLossStreak}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Выводы тренера */}
      {report.insights.length > 0 && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
              Выводы тренера по вашему профилю
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {report.insights.map((ins) => (
              <div
                key={ins.id}
                className={`rounded-xl border p-3 text-xs ${
                  ins.severity === 'strength'
                    ? 'border-[var(--success-border)] bg-[var(--success-soft)]'
                    : ins.severity === 'warning'
                      ? 'border-[var(--warning-border)] bg-[var(--warning-soft)]'
                      : 'border-[var(--info-border)] bg-[var(--info-soft)]'
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 font-semibold ${
                    ins.severity === 'strength'
                      ? 'text-[var(--success)]'
                      : ins.severity === 'warning'
                        ? 'text-[var(--warning)]'
                        : 'text-[var(--info)]'
                  }`}
                >
                  {ins.severity === 'strength' ? (
                    <Award className="h-3.5 w-3.5 shrink-0" />
                  ) : ins.severity === 'warning' ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {ins.title}
                </div>
                <p className="mt-1 leading-relaxed text-[var(--text-primary)]">
                  {ins.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. График рейтинга */}
      <RatingTrendChart
        points={report.ratingTrend}
        timeControls={report.timeControls}
        defaultTimeClass={report.mostPlayedTimeClass}
      />

      {/* 4. Где теряются очки и Детектор тильта */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Причины поражений */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
            Причины поражений ({report.lossTerminations.totalLosses})
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {[
              { label: 'Сдача', count: report.lossTerminations.resignation, color: 'bg-[var(--info-dot)]' },
              { label: 'Мат', count: report.lossTerminations.checkmate, color: 'bg-[var(--danger-dot)]' },
              { label: 'Время (цейтнот)', count: report.lossTerminations.timeout, color: 'bg-[var(--warning-dot)]' },
              { label: 'Другое', count: report.lossTerminations.other, color: 'bg-[var(--text-muted)]' },
            ].map((item) => {
              const pct =
                report.lossTerminations.totalLosses > 0
                  ? Math.round(
                      (item.count / report.lossTerminations.totalLosses) * 100
                    )
                  : 0;
              return (
                <div key={item.label}>
                  <div className="mb-1 flex justify-between text-[var(--text-secondary)]">
                    <span>{item.label}</span>
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-deep)]">
                    <div
                      className={`h-full ${item.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Длительность поражений */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
            На какой стадии вы проигрываете
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {report.lossLengthBuckets.map((b) => (
              <div key={b.id}>
                <div className="mb-1 flex justify-between gap-2 text-[var(--text-secondary)]">
                  <span className="truncate">{b.label}</span>
                  <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)]">
                    {b.losses} ({b.lossPctOfLosses}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-deep)]">
                  <div
                    className="h-full bg-[var(--accent)]"
                    style={{ width: `${b.lossPctOfLosses}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Детектор тильта */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif-title flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
              <Flame className="h-4 w-4 text-[var(--danger)]" />
              Детектор тильта
            </h3>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                report.tilt.tiltRisk === 'high'
                  ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                  : report.tilt.tiltRisk === 'moderate'
                    ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                    : 'bg-[var(--success-soft)] text-[var(--success)]'
              }`}
            >
              {report.tilt.tiltRisk === 'high'
                ? 'Высокий риск'
                : report.tilt.tiltRisk === 'moderate'
                  ? 'Умеренный риск'
                  : 'В норме'}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">
                Свежие ({report.tilt.freshGames})
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-[var(--text-primary)]">
                {report.tilt.freshScorePct !== null
                  ? `${report.tilt.freshScorePct}%`
                  : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">
                После поражения ({report.tilt.postLossGames})
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-[var(--text-primary)]">
                {report.tilt.postLossScorePct !== null
                  ? `${report.tilt.postLossScorePct}%`
                  : '—'}
              </div>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
            Сравнивается результативность в партиях, начатых в течение 30 минут
            после поражения, со свежими партиями.
          </p>
        </div>
      </section>

      {/* 5. Статистика по дебютам */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
            Статистика по дебютам
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setOpeningColor('white');
                  setSelectedOpeningKey(null);
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  openingColor === 'white'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                ♔ Белыми
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpeningColor('black');
                  setSelectedOpeningKey(null);
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  openingColor === 'black'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                ♚ Чёрными
              </button>
            </div>

            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5 text-xs">
              {(
                [
                  ['freq', 'По частоте'],
                  ['worst', 'Худшие'],
                  ['best', 'Лучшие'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOpeningSort(val)}
                  className={`rounded-md px-2 py-1 font-medium transition ${
                    openingSort === val
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          {displayedOpenings.slice(0, 10).map((op) => {
            const isSelected = selectedOpeningKey === op.key;
            return (
              <button
                key={op.key}
                type="button"
                onClick={() =>
                  setSelectedOpeningKey(isSelected ? null : op.key)
                }
                className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                  isSelected
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {op.eco && (
                    <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
                      {op.eco}
                    </span>
                  )}
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {op.name}
                  </span>
                  {op.gambitForgeFamily && (
                    <span className="rounded bg-[var(--info-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--info)]">
                      Есть в GambitForge
                    </span>
                  )}
                  {op.status === 'strength' && (
                    <span className="rounded bg-[var(--success-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                      Сильная
                    </span>
                  )}
                  {op.status === 'weakness' && (
                    <span className="rounded bg-[var(--danger-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--danger)]">
                      Слабая
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-3 font-mono text-[11px]">
                  <span className="text-[var(--text-muted)]">
                    {op.games} игр ({op.wins}W/{op.draws}D/{op.losses}L)
                  </span>
                  <span className="font-bold text-[var(--text-primary)]">
                    {op.scorePct}%
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6. Приоритетные партии для разбора */}
      {report.priorityGames.length > 0 && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <h3 className="font-serif-title mb-3 text-sm font-semibold text-[var(--text-primary)]">
            Приоритетные партии для разбора (Топ-{report.priorityGames.length})
          </h3>
          <div className="space-y-2">
            {report.priorityGames.map((item) => {
              const g = item.game;
              return (
                <div
                  key={`prio-${g.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning)]">
                        {item.reasonTag}
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {g.userColor === 'black' ? '♚' : '♔'} vs {g.opponent}
                        {g.opponentRating ? ` (${g.opponentRating})` : ''}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-muted)]">
                      {g.openingName ?? g.eco ?? 'Дебют'} ·{' '}
                      {g.moveCount ?? Math.ceil(g.movesSan.length / 2)} ход.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenFullReview(g)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Полный разбор
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 7. Полный список партий с фильтрами */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
            Все партии ({filteredGames.length})
            {selectedOpeningKey && (
              <button
                type="button"
                onClick={() => setSelectedOpeningKey(null)}
                className="ml-2 text-xs font-normal text-[var(--accent)] underline"
              >
                Сбросить дебют
              </button>
            )}
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5 text-xs">
              {(
                [
                  ['all', 'Все'],
                  ['white', '♔ Белые'],
                  ['black', '♚ Чёрные'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setListColorFilter(val)}
                  className={`rounded-md px-2 py-1 font-medium transition ${
                    listColorFilter === val
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5 text-xs">
              {(
                [
                  ['all', 'Все'],
                  ['win', 'Победы'],
                  ['loss', 'Поражения'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setListResultFilter(val)}
                  className={`rounded-md px-2 py-1 font-medium transition ${
                    listResultFilter === val
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
          {filteredGames.map((g) => (
            <div
              key={g.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      g.result === 'win'
                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                        : g.result === 'loss'
                          ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                          : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {g.result === 'win' ? 'В' : g.result === 'loss' ? 'П' : 'Н'}
                  </span>
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {g.userColor === 'black' ? '♚' : '♔'} vs {g.opponent}
                    {g.opponentRating ? ` (${g.opponentRating})` : ''}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                  {g.openingName ?? g.eco ?? 'Дебют'} ·{' '}
                  {g.moveCount ?? Math.ceil(g.movesSan.length / 2)} ход. ·{' '}
                  {new Date(g.playedAt ?? g.date).toLocaleDateString('ru-RU')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenFullReview(g)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] hover:brightness-95"
              >
                <Search className="h-3 w-3" />
                Полный разбор
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
