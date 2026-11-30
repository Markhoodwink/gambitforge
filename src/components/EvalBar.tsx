import {
  cpToWinPercent,
  formatEvalLabel,
} from '../engine/gameReviewEngine';
import type { PlayerColor } from '../types/opening';

export interface EvalBarProps {
  evalCpWhite: number;
  mateWhite: number | null;
  orientation: PlayerColor;
}

export function EvalBar({ evalCpWhite, mateWhite, orientation }: EvalBarProps) {
  const whitePct = cpToWinPercent(evalCpWhite, mateWhite);
  const label = formatEvalLabel(evalCpWhite, mateWhite);
  const whiteWinning =
    mateWhite !== null ? mateWhite > 0 : evalCpWhite >= 0;

  // When White is at bottom: White bar fills from bottom, Black fills from top.
  // When Black is at bottom: White bar fills from top, Black fills from bottom.
  const whiteIsBottom = orientation === 'white';

  return (
    <div
      className="relative flex w-6 shrink-0 flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[#23201c] select-none sm:w-7"
      aria-label={`Оценка позиции: ${label}`}
      title={`Оценка: ${label}`}
    >
      <div
        className="w-full bg-[#f0ebe1] transition-[height] duration-300 ease-out"
        style={{
          height: `${whitePct}%`,
          order: whiteIsBottom ? 2 : 1,
        }}
      />
      <div
        className="w-full bg-[#23201c] transition-[height] duration-300 ease-out"
        style={{
          height: `${100 - whitePct}%`,
          order: whiteIsBottom ? 1 : 2,
        }}
      />

      <span
        className={`pointer-events-none absolute inset-x-0 text-center font-mono text-[9px] font-bold tracking-tight ${
          whiteWinning
            ? whiteIsBottom
              ? 'bottom-1 text-[#1d1b18]'
              : 'top-1 text-[#1d1b18]'
            : whiteIsBottom
              ? 'top-1 text-[#f2ece1]'
              : 'bottom-1 text-[#f2ece1]'
        }`}
      >
        {label}
      </span>
    </div>
  );
}
