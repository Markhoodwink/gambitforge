import { useEffect, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';

export interface ChessBoardProps {
  fen: string;
  orientation?: cg.Color;
  turnColor: cg.Color;
  movableColor?: cg.Color;
  dests: cg.Dests;
  lastMove?: cg.Key[];
  check?: cg.Color | boolean;
  autoShapes?: DrawShape[];
  onMove: (orig: cg.Key, dest: cg.Key) => void;
}

export function ChessBoard({
  fen,
  orientation = 'white',
  turnColor,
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

  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initialConfig: Config = {
      fen,
      orientation,
      turnColor,
      lastMove,
      check,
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
        enabled: true,
        showGhost: true,
      },
      selectable: {
        enabled: true,
      },
      movable: {
        free: false,
        color: movableColor,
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
        autoShapes,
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
      turnColor,
      lastMove,
      check,
      movable: {
        free: false,
        color: movableColor,
        dests,
        showDests: true,
      },
      drawable: {
        autoShapes,
      },
    });
  }, [fen, orientation, turnColor, movableColor, dests, lastMove, check, autoShapes]);

  return (
    <div className="gambit-board relative aspect-square w-full select-none rounded-xl ring-1 ring-[#ece0cc]/12 overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
