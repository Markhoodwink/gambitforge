import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  buildAutoShapesSignature,
  buildBoardStateSignature,
  getSquareBadgePosition,
} from '../engine/boardConfigUtils';
import { normalizeToSixFieldFen } from '../engine/chessUtils';
import { getTurnColorFromFen } from '../engine/openingGraph';

export interface BoardMoveBadge {
  square: cg.Key;
  symbol: string;
  bgColor: string;
  textColor?: string;
  title?: string;
}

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
  moveBadge?: BoardMoveBadge | null;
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

export const ChessBoard = memo(function ChessBoard({
  fen,
  orientation = 'white',
  playerColor,
  interactive,
  movableColor,
  dests,
  lastMove,
  check = false,
  autoShapes = [],
  moveBadge = null,
  onMove,
}: ChessBoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  const lastBoardSigRef = useRef<string>('');
  const lastShapesSigRef = useRef<string>('');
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

  const safeFen = useMemo(() => normalizeToSixFieldFen(fen), [fen]);
  const resolvedTurnColor = useMemo(
    () => getTurnColorFromFen(safeFen),
    [safeFen]
  );
  const isInteractive =
    interactive ?? (dests.size > 0 && Boolean(movableColor ?? playerColor));
  const resolvedMovableColor: cg.Color | undefined = isInteractive
    ? (movableColor ?? playerColor ?? resolvedTurnColor)
    : undefined;

  const cleanShapes = useMemo(
    () => dedupeHighlightWithArrowDest(autoShapes),
    [autoShapes]
  );

  const boardSig = useMemo(
    () =>
      buildBoardStateSignature({
        fen: safeFen,
        orientation,
        turnColor: resolvedTurnColor,
        isInteractive,
        movableColor: resolvedMovableColor,
        dests,
        lastMove,
        check,
      }),
    [
      safeFen,
      orientation,
      resolvedTurnColor,
      isInteractive,
      resolvedMovableColor,
      dests,
      lastMove,
      check,
    ]
  );

  const shapesSig = useMemo(
    () => buildAutoShapesSignature(cleanShapes),
    [cleanShapes]
  );

  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Always mount with viewOnly: false so chessground attaches touch/mouse
    // listeners permanently; toggle interactivity via api.set() below.
    const initialConfig: Config = {
      fen: safeFen,
      orientation,
      turnColor: resolvedTurnColor,
      lastMove,
      check,
      viewOnly: false,
      coordinates: true,
      highlight: {
        lastMove: true,
        check: true,
      },
      animation: {
        enabled: true,
        duration: 165,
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
        dests: isInteractive ? dests : new Map(),
        showDests: isInteractive,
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
        defaultSnapToValidMove: true,
        eraseOnClick: true,
        brushes: ATELIER_BRUSHES,
        autoShapes: cleanShapes,
      },
    };

    const api = Chessground(el, initialConfig);
    apiRef.current = api;
    if (!isInteractive) {
      api.set({ viewOnly: true });
    }
    lastBoardSigRef.current = boardSig;
    lastShapesSigRef.current = shapesSig;
    syncBoundsIfNeeded(false);

    const observer = new ResizeObserver(() => {
      syncBoundsIfNeeded(true);
    });
    observer.observe(el);

    const handlePointerSync = () => {
      clearBoundsCache();
      const rect = el.getBoundingClientRect();
      lastRectRef.current = {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      };
    };
    el.addEventListener('pointerdown', handlePointerSync, { capture: true });
    el.addEventListener('mousedown', handlePointerSync, { capture: true });
    el.addEventListener('touchstart', handlePointerSync, {
      capture: true,
      passive: true,
    });
    window.addEventListener('scroll', clearBoundsCache, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', clearBoundsCache, { passive: true });

    return () => {
      el.removeEventListener('pointerdown', handlePointerSync, {
        capture: true,
      });
      el.removeEventListener('mousedown', handlePointerSync, {
        capture: true,
      });
      el.removeEventListener('touchstart', handlePointerSync, {
        capture: true,
      });
      window.removeEventListener('scroll', clearBoundsCache, {
        capture: true,
      });
      window.removeEventListener('resize', clearBoundsCache);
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

    const boardChanged = boardSig !== lastBoardSigRef.current;
    const shapesChanged = shapesSig !== lastShapesSigRef.current;

    if (!boardChanged && !shapesChanged) {
      return;
    }

    if (boardChanged) {
      lastBoardSigRef.current = boardSig;
      api.set({
        fen: safeFen,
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
          dests: isInteractive ? dests : new Map(),
          showDests: isInteractive,
        },
      });
    }

    if (shapesChanged) {
      lastShapesSigRef.current = shapesSig;
      api.setAutoShapes(cleanShapes);
    }

    if (boardChanged) {
      const rafId = window.requestAnimationFrame(() => {
        syncBoundsIfNeeded(false);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [
    boardSig,
    shapesSig,
    safeFen,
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

  const badgePos = useMemo(
    () =>
      moveBadge ? getSquareBadgePosition(moveBadge.square, orientation) : null,
    [moveBadge, orientation]
  );

  return (
    <div
      data-interactive={isInteractive ? 'true' : 'false'}
      data-turn={resolvedTurnColor}
      data-movable={resolvedMovableColor ?? ''}
      className="gambit-board relative aspect-square w-full select-none overflow-hidden rounded-[6px]"
    >
      <div
        ref={containerRef}
        className="relative aspect-square h-full w-full border-0 p-0"
      />
      {moveBadge && badgePos && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
        >
          <span
            title={moveBadge.title}
            className="absolute flex h-[23px] min-w-[23px] items-center justify-center rounded-full px-1 font-mono text-[11px] leading-none font-extrabold shadow-md ring-2 ring-white/90"
            style={{
              left: `${badgePos.rightPct}%`,
              top: `${badgePos.topPct}%`,
              transform: 'translate(-88%, 8%)',
              backgroundColor: moveBadge.bgColor,
              color: moveBadge.textColor ?? '#ffffff',
            }}
          >
            {moveBadge.symbol}
          </span>
        </div>
      )}
    </div>
  );
});
