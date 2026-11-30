import { useCallback, useEffect, useMemo, useRef } from 'react';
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
  const lastRectRef = useRef<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  const clearBoundsCache = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    const cgApi = api as unknown as {
      state?: { dom?: { bounds?: { clear?: () => void } } };
    };
    if (cgApi.state?.dom?.bounds?.clear) {
      cgApi.state.dom.bounds.clear();
    } else {
      window.dispatchEvent(new Event('scroll'));
    }
  }, []);

  const syncBoundsIfNeeded = useCallback(
    (allowRedraw = false) => {
      const el = containerRef.current;
      const api = apiRef.current;
      if (!el || !api) return;
      const rect = el.getBoundingClientRect();
      const prev = lastRectRef.current;
      const sizeChanged =
        !prev ||
        Math.abs(rect.width - prev.width) >= 0.5 ||
        Math.abs(rect.height - prev.height) >= 0.5;
      const posChanged =
        !prev ||
        Math.abs(rect.top - prev.top) >= 0.5 ||
        Math.abs(rect.left - prev.left) >= 0.5;

      if (sizeChanged || posChanged) {
        lastRectRef.current = {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        };
        if (allowRedraw && sizeChanged) {
          api.redrawAll();
        } else {
          clearBoundsCache();
        }
      }
    },
    [clearBoundsCache]
  );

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
    syncBoundsIfNeeded(false);

    const observer = new ResizeObserver(() => {
      syncBoundsIfNeeded(true);
    });
    observer.observe(el);

    const handlePointerSync = () => {
      syncBoundsIfNeeded(false);
    };
    el.addEventListener('pointerdown', handlePointerSync, { capture: true });
    el.addEventListener('touchstart', handlePointerSync, {
      capture: true,
      passive: true,
    });

    return () => {
      el.removeEventListener('pointerdown', handlePointerSync, {
        capture: true,
      });
      el.removeEventListener('touchstart', handlePointerSync, {
        capture: true,
      });
      observer.disconnect();
      api.destroy();
      apiRef.current = null;
      lastRectRef.current = null;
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

    const rafId = window.requestAnimationFrame(() => {
      syncBoundsIfNeeded(false);
    });
    return () => window.cancelAnimationFrame(rafId);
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
    syncBoundsIfNeeded,
  ]);

  return (
    <div className="gambit-board relative aspect-square w-full select-none overflow-hidden rounded-xl">
      <div
        ref={containerRef}
        onPointerDownCapture={() => syncBoundsIfNeeded(false)}
        className="relative aspect-square h-full w-full border-0 p-0"
      />
    </div>
  );
}
