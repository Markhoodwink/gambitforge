import {
  cpToWinPercent,
  type MoveClassification,
  type ReviewedMove,
} from '../engine/gameReviewEngine';

export interface EvalGraphProps {
  moves: ReviewedMove[];
  activePly: number;
  onSelectPly: (ply: number) => void;
  compact?: boolean;
}

function markerColor(cls: MoveClassification): string | null {
  if (cls === 'brilliant') return '#06b6d4';
  if (cls === 'inaccuracy') return '#d97706';
  if (cls === 'mistake') return '#ea580c';
  if (cls === 'miss') return '#f59e0b';
  if (cls === 'blunder') return '#dc2626';
  return null;
}

export function EvalGraph({
  moves,
  activePly,
  onSelectPly,
  compact = false,
}: EvalGraphProps) {
  if (moves.length === 0) return null;

  const width = 400;
  const height = 88;
  const midY = height / 2;
  const totalPoints = moves.length + 1;

  const points: Array<{ ply: number; x: number; y: number; color: string | null }> = [
    { ply: 0, x: 0, y: midY, color: null },
  ];

  for (let i = 0; i < moves.length; i += 1) {
    const m = moves[i];
    const whitePct = cpToWinPercent(m.evalAfterWhiteCp, m.mateAfterWhite);
    const x = ((i + 1) / (totalPoints - 1)) * width;
    // whitePct 100 -> y=4, whitePct 50 -> y=midY, whitePct 0 -> y=height-4
    const y = Math.max(4, Math.min(height - 4, height - (whitePct / 100) * height));
    points.push({
      ply: m.ply,
      x,
      y,
      color: markerColor(m.classification),
    });
  }

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${width} ${midY} L 0 ${midY} Z`;

  const clampedActive = Math.max(0, Math.min(moves.length, activePly));
  const cursorX =
    totalPoints > 1 ? (clampedActive / (totalPoints - 1)) * width : 0;

  return (
    <div
      className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
        compact ? 'p-2' : 'p-2.5'
      }`}
    >
      <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-[var(--text-muted)]">
        <span>График оценки (нажмите на ход)</span>
        <span className="font-mono">
          Ход {clampedActive > 0 ? Math.ceil(clampedActive / 2) : 0} /{' '}
          {Math.ceil(moves.length / 2)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`${
          compact ? 'h-14' : 'h-20'
        } w-full cursor-pointer overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[#1f1c18]`}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0) return;
          const ratio = Math.max(
            0,
            Math.min(1, (e.clientX - rect.left) / rect.width)
          );
          const ply = Math.round(ratio * moves.length);
          onSelectPly(ply);
        }}
      >
        <defs>
          <clipPath id="eval-white-clip">
            <rect x="0" y="0" width={width} height={midY} />
          </clipPath>
          <clipPath id="eval-black-clip">
            <rect x="0" y={midY} width={width} height={midY} />
          </clipPath>
        </defs>

        {/* White advantage fill above midline */}
        <path
          d={areaPath}
          fill="rgba(242, 236, 225, 0.85)"
          clipPath="url(#eval-white-clip)"
        />
        {/* Black advantage fill below midline */}
        <path
          d={areaPath}
          fill="rgba(60, 56, 50, 0.9)"
          clipPath="url(#eval-black-clip)"
        />

        {/* Midline 0.0 */}
        <line
          x1="0"
          y1={midY}
          x2={width}
          y2={midY}
          stroke="rgba(212, 162, 83, 0.4)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {/* Evaluation curve */}
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="1.75"
        />

        {/* Key moment markers */}
        {points.map(
          (p) =>
            p.color && (
              <circle
                key={p.ply}
                cx={p.x}
                cy={p.y}
                r={p.ply === clampedActive ? 4.2 : 2.8}
                fill={p.color}
                stroke="#131210"
                strokeWidth="1"
              />
            )
        )}

        {/* Active ply cursor */}
        <line
          x1={cursorX}
          y1="0"
          x2={cursorX}
          y2={height}
          stroke="var(--accent)"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}
