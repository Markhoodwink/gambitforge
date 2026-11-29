import { useEffect, useMemo, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import { getTurnColorFromFen } from '../engine/openingGraph';

export interface ChessBoardProps {
  fen: string;
  orientation?: cg.Color;
  playerColor?: cg.Color;
  interactive?: boolean;
  turnColor?: cg.Color;
  movableColor?: cg.Color;
  dests: cg.Dests;
  lastMove?: cg.Key[];
  check?: cg.Color | boolean;
  autoShapes?: DrawShape[];
  onMove: (orig: cg.Key, dest: cg.Key) => void;
}

const ATELIER_BRUSHES = {
  green: { key: 'g', color: '#458958', opacity: 0.88, lineWidth: 6.5 },
  red: { key: 'r', color: '#c95353', opacity: 0.88, lineWidth: 6.5 },
  yellow: { key: 'y', color: '#d4a253', opacity: 0.9, lineWidth: 6.5 },
  blue: { key: 'b', color: '#5683a8', opacity: 0.88, lineWidth: 6.5 },
};

function dedupeHighlightWithArrowDest(shapes: DrawShape[]): DrawShape[] {
  const arrowDestBrushes = new Set<string>();
  for (const s of shapes) {
    if (s.dest && s.brush) {
      arrowDestBrushes.add(`${s.dest}:${s.brush}`);
    }
  }
  return shapes.filter(
    (s) => s.dest || !s.brush || !arrowDestBrushes.has(`${s.orig}:${s.brush}`)
  );
}

export function ChessBoard({
  fen,
  orientation = 'white',
  playerColor,
  interactive,
  movableColor,
  dests,
  lastMove,
  check = false,
  autoShapes = [],
  onMove,
}: ChessBoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);

  const resolvedTurnColor = useMemo(() => getTurnColorFromFen(fen), [fen]);
  const isInteractive =
    interactive ?? (dests.size > 0 && Boolean(movableColor ?? playerColor));
  const resolvedMovableColor: cg.Color | undefined = isInteractive
    ? (movableColor ?? playerColor ?? resolvedTurnColor)
    : undefined;

  const cleanShapes = useMemo(
    () => dedupeHighlightWithArrowDest(autoShapes),
    [autoShapes]
  );

  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initialConfig: Config = {
      fen,
      orientation,
      turnColor: resolvedTurnColor,
      lastMove,
      check,
      viewOnly: !isInteractive,
      coordinates: true,
      highlight: {
        lastMove: true,
        check: true,
      },
      animation: {
        enabled: true,
        duration: 220,
      },
      draggable: {
        enabled: isInteractive,
        showGhost: true,
      },
      selectable: {
        enabled: isInteractive,
      },
      movable: {
        free: false,
        color: resolvedMovableColor,
        dests,
        showDests: true,
        rookCastle: true,
        events: {
          after: (orig, dest) => {
            onMoveRef.current(orig, dest);
          },
        },
      },
      drawable: {
        enabled: true,
        visible: true,
        eraseOnClick: false,
        brushes: ATELIER_BRUSHES,
        autoShapes: cleanShapes,
      },
    };

    const api = Chessground(el, initialConfig);
    apiRef.current = api;

    const observer = new ResizeObserver(() => {
      api.redrawAll();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      api.destroy();
      apiRef.current = null;
    };
    // Mount once; subsequent updates flow through api.set() below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;

    api.set({
      fen,
      orientation,
      turnColor: resolvedTurnColor,
      lastMove,
      check,
      viewOnly: !isInteractive,
      draggable: {
        enabled: isInteractive,
        showGhost: true,
      },
      selectable: {
        enabled: isInteractive,
      },
      movable: {
        free: false,
        color: resolvedMovableColor,
        dests,
        showDests: true,
      },
      drawable: {
        autoShapes: cleanShapes,
      },
    });
  }, [
    fen,
    orientation,
    resolvedTurnColor,
    isInteractive,
    resolvedMovableColor,
    dests,
    lastMove,
    check,
    cleanShapes,
  ]);

  return (
    <div className="gambit-board relative aspect-square w-full select-none overflow-hidden rounded-xl">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
