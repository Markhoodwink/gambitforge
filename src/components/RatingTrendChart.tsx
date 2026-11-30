import { useMemo, useState } from 'react';
import type {
  RatingTrendPoint,
  TimeControlStats,
} from '../engine/profileAnalytics';
import type { TimeControlClass } from '../types/opening';

export interface RatingTrendChartProps {
  points: RatingTrendPoint[];
  timeControls: TimeControlStats[];
  defaultTimeClass: Exclude<TimeControlClass, 'other'>;
}

export function RatingTrendChart({
  points,
  timeControls,
  defaultTimeClass,
}: RatingTrendChartProps) {
  const availableControls = useMemo(
    () => timeControls.filter((tc) => tc.games > 0),
    [timeControls]
  );

  const [selectedTc, setSelectedTc] = useState<
    Exclude<TimeControlClass, 'other'>
  >(defaultTimeClass);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeTc = availableControls.some((c) => c.timeClass === selectedTc)
    ? selectedTc
    : availableControls[0]?.timeClass ?? defaultTimeClass;

  const filteredPoints = useMemo(
    () => points.filter((p) => p.timeClass === activeTc),
    [points, activeTc]
  );

  if (points.length === 0) return null;

  const width = 440;
  const height = 110;
  const padX = 12;
  const padY = 14;

  const ratings = filteredPoints.map((p) => p.rating);
  const minRating = ratings.length > 0 ? Math.min(...ratings) : 1500;
  const maxRating = ratings.length > 0 ? Math.max(...ratings) : 1500;
  const span = Math.max(20, maxRating - minRating);
  const startRating = ratings[0] ?? 0;
  const currentRating = ratings[ratings.length - 1] ?? 0;
  const delta = filteredPoints.length >= 2 ? currentRating - startRating : 0;

  const coords = filteredPoints.map((p, idx) => {
    const x =
      filteredPoints.length > 1
        ? padX + (idx / (filteredPoints.length - 1)) * (width - padX * 2)
        : width / 2;
    const y =
      height -
      padY -
      ((p.rating - minRating) / span) * (height - padY * 2);
    return { ...p, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const hovered =
    hoveredIdx !== null && coords[hoveredIdx] ? coords[hoveredIdx] : null;

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
            Динамика рейтинга по выборке
          </h3>
          {filteredPoints.length >= 2 && (
            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className="text-[var(--text-secondary)]">
                {startRating} → <strong className="text-[var(--text-primary)]">{currentRating}</strong>
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                  delta > 0
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : delta < 0
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'bg-[var(--bg-surface-2)] text-[var(--text-muted)]'
                }`}
              >
                {delta > 0 ? `+${delta}` : delta}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                (мин. {minRating} · макс. {maxRating})
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-1">
          {availableControls.map((tc) => (
            <button
              key={tc.timeClass}
              type="button"
              onClick={() => {
                setSelectedTc(tc.timeClass);
                setHoveredIdx(null);
              }}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                activeTc === tc.timeClass
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tc.label} ({tc.games})
            </button>
          ))}
        </div>
      </div>

      {coords.length < 2 ? (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-5 text-center text-xs text-[var(--text-muted)]">
          Недостаточно рейтинговых партий в этом контроле для построения графика.
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-28 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)]"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <path
              d={linePath}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {coords.map((c, idx) => (
              <circle
                key={c.gameId}
                cx={c.x}
                cy={c.y}
                r={hoveredIdx === idx ? 4.5 : 2.6}
                fill={
                  c.result === 'win'
                    ? 'var(--success-dot)'
                    : c.result === 'loss'
                      ? 'var(--danger-dot)'
                      : 'var(--text-muted)'
                }
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
              />
            ))}
          </svg>

          {hovered && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-1.5 text-xs">
              <span className="font-medium text-[var(--text-primary)]">
                {new Date(hovered.playedAt).toLocaleDateString('ru-RU')} · vs{' '}
                {hovered.opponent}
              </span>
              <span className="font-mono font-semibold text-[var(--accent)]">
                Рейтинг {hovered.rating} ·{' '}
                {hovered.result === 'win'
                  ? 'Победа'
                  : hovered.result === 'draw'
                    ? 'Ничья'
                    : 'Поражение'}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
