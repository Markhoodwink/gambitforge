import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Eye,
  EyeOff,
  FileUp,
  Lightbulb,
  ListTree,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { ChessBoard, type BoardMoveBadge } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { safeCreateChess } from '../engine/chessUtils';
import {
  CLASSIFICATION_META,
  extractLichessGameId,
  formatEvalLabel,
  type GameReviewReport,
  type MoveClassification,
  type PositionEval,
  type ReviewedMove,
} from '../engine/gameReviewEngine';
import {
  evaluateSingleExplorationMove,
  fetchLichessGamePgnById,
  REVIEW_DEPTH_BY_PRESET,
  REVIEW_MOVETIME_BY_PRESET,
  runFullGameReview,
  streamPositionTopLines,
  type ExplorationStep,
  type FormattedEngineLine,
  type ReviewProgress,
  type ReviewSpeedPreset,
} from '../engine/gameReviewRunner';
import { getLegalDests, getTurnColorFromFen, toUci } from '../engine/openingGraph';
import { stockfishEngine } from '../engine/stockfishWorker';
import type { PlayerColor } from '../types/opening';

const SAMPLE_PGN = `[Event "Пример разбора партии"]
[White "Игрок"]
[Black "Соперник"]
[WhiteElo "1620"]
[BlackElo "1650"]
[Result "1-0"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5 Be7 6. e3 c6 7. Bd3 Nbd7 8. Qc2 O-O 9. Nge2 Re8 10. O-O Nf8 11. f3 Ng6 12. e4 dxe4 13. fxe4 Ng4 14. Bxe7 Qxe7 15. Qd2 Qh4 16. h3 Nf6 17. e5 Nh5 18. Bxg6 hxg6 19. Nf4 Ng3 20. Rf3 Bf5 21. Qf2 Ne4 22. Qxh4 1-0`;

export interface InitialGameReviewRequest {
  id: string;
  pgn: string;
  orientation?: PlayerColor;
}

export interface GameReviewViewProps {
  initialRequest?: InitialGameReviewRequest | null;
}

interface ExplorationBranch {
  anchorPly: number;
  moves: ExplorationStep[];
  activeIndex: number;
  pendingMove: {
    fenAfter: string;
    lastMove: [cg.Key, cg.Key];
    san: string;
    side: 'w' | 'b';
    moveNumber: number;
  } | null;
}

const BREAKDOWN_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

const BADGE_PALETTE: Record<
  MoveClassification,
  { bgColor: string; textColor?: string }
> = {
  brilliant: { bgColor: '#1BA9B5' },
  great: { bgColor: '#3B82F6' },
  best: { bgColor: '#81B64C' },
  book: { bgColor: '#A88865' },
  excellent: { bgColor: '#81B64C' },
  good: { bgColor: '#6b7280' },
  inaccuracy: { bgColor: '#F0C15C', textColor: '#18181b' },
  mistake: { bgColor: '#E68A2E' },
  miss: { bgColor: '#EE6B5B' },
  blunder: { bgColor: '#CA3431' },
};

function makeBoardBadge(
  square: string,
  cls: MoveClassification
): BoardMoveBadge {
  const meta = CLASSIFICATION_META[cls];
  const palette = BADGE_PALETTE[cls];
  return {
    square: square as cg.Key,
    symbol: meta.shortBadge,
    bgColor: palette.bgColor,
    textColor: palette.textColor,
    title: meta.label,
  };
}

function playedArrowBrush(
  cls: MoveClassification
): 'green' | 'blue' | 'yellow' | 'red' {
  if (
    cls === 'brilliant' ||
    cls === 'great' ||
    cls === 'best' ||
    cls === 'excellent'
  ) {
    return 'green';
  }
  if (cls === 'book' || cls === 'good') return 'blue';
  if (cls === 'inaccuracy' || cls === 'miss') return 'yellow';
  return 'red';
}

export function GameReviewView({ initialRequest }: GameReviewViewProps) {
  const [pgnInput, setPgnInput] = useState<string>(
    () => initialRequest?.pgn ?? ''
  );
  const [speedPreset, setSpeedPreset] = useState<ReviewSpeedPreset>('standard');
  const [orientation, setOrientation] = useState<PlayerColor>(
    () => initialRequest?.orientation ?? 'white'
  );
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<GameReviewReport | null>(null);
  const [showInputPanel, setShowInputPanel] = useState<boolean>(true);

  const [activePly, setActivePly] = useState<number>(0);
  const [rightTab, setRightTab] = useState<'overview' | 'moves'>('moves');
  const [showBestArrow, setShowBestArrow] = useState<boolean>(true);
  const [showTopLines, setShowTopLines] = useState<boolean>(false);
  const [topLinesState, setTopLinesState] = useState<{
    fen: string;
    depth: number;
    isStreaming: boolean;
    lines: FormattedEngineLine[];
  } | null>(null);

  // PV line stepper state
  const [pvMode, setPvMode] = useState<boolean>(false);
  const [pvStep, setPvStep] = useState<number>(0);

  // Free What-If exploration branch
  const [explorationBranch, setExplorationBranch] =
    useState<ExplorationBranch | null>(null);

  // Interactive Retry state
  const [retryMode, setRetryMode] = useState<boolean>(false);
  const [retryFeedback, setRetryFeedback] = useState<{
    kind: 'prompt' | 'success' | 'try_again' | 'checking';
    text: string;
  } | null>(null);
  const [retryMoveResult, setRetryMoveResult] = useState<{
    fenAfter: string;
    lastMove: [cg.Key, cg.Key];
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const explorationAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastHandledRequestIdRef = useRef<string | null>(null);
  const mobileRibbonRef = useRef<HTMLDivElement | null>(null);

  const resetSubModes = useCallback(() => {
    explorationAbortRef.current?.abort();
    explorationAbortRef.current = null;
    setExplorationBranch(null);
    setPvMode(false);
    setPvStep(0);
    setRetryMode(false);
    setRetryFeedback(null);
    setRetryMoveResult(null);
  }, []);

  const startReview = useCallback(
    async (
      rawInput: string,
      presetOverride?: ReviewSpeedPreset,
      orientationOverride?: PlayerColor
    ) => {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        setError('Вставьте PGN, список ходов или ссылку на партию Lichess.');
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setAnalyzing(true);
      setError(null);
      setProgress({ currentPly: 0, totalPlies: 1, percent: 0 });
      resetSubModes();

      try {
        let pgnToAnalyze = trimmed;
        const lichessId = extractLichessGameId(trimmed);
        if (lichessId) {
          pgnToAnalyze = await fetchLichessGamePgnById(
            lichessId,
            controller.signal
          );
          setPgnInput(pgnToAnalyze);
        }

        const preset = presetOverride ?? speedPreset;
        const result = await runFullGameReview({
          pgnOrMoves: pgnToAnalyze,
          preset,
          depth: REVIEW_DEPTH_BY_PRESET[preset],
          movetimeMs: REVIEW_MOVETIME_BY_PRESET[preset],
          onProgress: setProgress,
          signal: controller.signal,
        });

        setReport(result);
        if (orientationOverride) {
          setOrientation(orientationOverride);
        }
        setShowInputPanel(false);
        setActivePly(
          result.keyMomentPlies[0] ?? (result.moves.length > 0 ? 1 : 0)
        );
        setRightTab('moves');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Не удалось выполнить разбор партии.'
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setAnalyzing(false);
      }
    },
    [resetSubModes, speedPreset]
  );

  useEffect(() => {
    if (
      !initialRequest ||
      initialRequest.id === lastHandledRequestIdRef.current
    ) {
      return;
    }
    lastHandledRequestIdRef.current = initialRequest.id;
    void startReview(initialRequest.pgn, undefined, initialRequest.orientation);
  }, [initialRequest, startReview]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      explorationAbortRef.current?.abort();
    };
  }, []);

  const activeMove: ReviewedMove | null = useMemo(() => {
    if (!report || activePly <= 0) return null;
    return report.moves[activePly - 1] ?? null;
  }, [report, activePly]);

  const activeExplorationStep: ExplorationStep | null = useMemo(() => {
    if (!explorationBranch || explorationBranch.moves.length === 0) return null;
    return explorationBranch.moves[explorationBranch.activeIndex] ?? null;
  }, [explorationBranch]);

  // Auto-scroll active move in mobile horizontal ribbon
  useEffect(() => {
    const ribbon = mobileRibbonRef.current;
    if (!ribbon) return;
    const activeBtn = ribbon.querySelector<HTMLElement>(
      `[data-ply="${activePly}"]`
    );
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activePly, rightTab]);

  // Keyboard navigation
  useEffect(() => {
    if (!report) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        resetSubModes();
        setActivePly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        resetSubModes();
        setActivePly((p) => Math.min(report.moves.length, p + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [report, resetSubModes]);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setPgnInput(text);
    setError(null);
  };

  const jumpToPly = useCallback(
    (ply: number) => {
      if (!report) return;
      resetSubModes();
      setActivePly(Math.max(0, Math.min(report.moves.length, ply)));
      setRightTab('moves');
    },
    [report, resetSubModes]
  );

  const jumpToNextKeyMoment = useCallback(() => {
    if (!report || report.keyMomentPlies.length === 0) return;
    const next =
      report.keyMomentPlies.find((p) => p > activePly) ??
      report.keyMomentPlies[0];
    jumpToPly(next);
  }, [report, activePly, jumpToPly]);

  // Compute PV frames when pvMode is active
  const activePvSource = useMemo(() => {
    if (activeExplorationStep) {
      return {
        fenStart: activeExplorationStep.fenAfter,
        pvSan: activeExplorationStep.refutationPvSan,
        evalCpWhite: activeExplorationStep.evalAfter.evalCpWhite,
        mateWhite: activeExplorationStep.evalAfter.mateWhite,
      };
    }
    if (activeMove) {
      const isBadMove = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(
        activeMove.classification
      );
      const pv = isBadMove
        ? activeMove.pvSan
        : activeMove.refutationPvSan ?? activeMove.pvSan;
      const fenStart = isBadMove ? activeMove.fenBefore : activeMove.fenAfter;
      return {
        fenStart,
        pvSan: pv,
        evalCpWhite: isBadMove
          ? activeMove.evalBeforeWhiteCp
          : activeMove.evalAfterWhiteCp,
        mateWhite: isBadMove
          ? activeMove.mateBeforeWhite
          : activeMove.mateAfterWhite,
      };
    }
    return null;
  }, [activeExplorationStep, activeMove]);

  const pvFrames = useMemo(() => {
    if (!pvMode || !activePvSource || activePvSource.pvSan.length === 0) {
      return [];
    }
    const chess = safeCreateChess(activePvSource.fenStart);
    const list: Array<{
      fen: string;
      san: string;
      lastMove: [cg.Key, cg.Key];
    }> = [];
    for (const san of activePvSource.pvSan) {
      try {
        const res = chess.move(san);
        if (!res) break;
        list.push({
          fen: chess.fen(),
          san: res.san,
          lastMove: [res.from as cg.Key, res.to as cg.Key],
        });
      } catch {
        break;
      }
    }
    return list;
  }, [pvMode, activePvSource]);

  const currentBoardState = useMemo(() => {
    if (!report) {
      return {
        fen: safeCreateChess().fen(),
        lastMove: undefined as [cg.Key, cg.Key] | undefined,
        evalCpWhite: 0,
        mateWhite: null as number | null,
      };
    }
    if (retryMode && activeMove) {
      if (retryMoveResult) {
        return {
          fen: retryMoveResult.fenAfter,
          lastMove: retryMoveResult.lastMove,
          evalCpWhite: activeMove.evalBeforeWhiteCp,
          mateWhite: activeMove.mateBeforeWhite,
        };
      }
      const prevMove = activePly > 1 ? report.moves[activePly - 2] : null;
      return {
        fen: activeMove.fenBefore,
        lastMove: prevMove
          ? ([prevMove.from as cg.Key, prevMove.to as cg.Key] as [
              cg.Key,
              cg.Key,
            ])
          : undefined,
        evalCpWhite: activeMove.evalBeforeWhiteCp,
        mateWhite: activeMove.mateBeforeWhite,
      };
    }
    if (pvMode && pvFrames.length > 0 && pvStep > 0) {
      const frame = pvFrames[Math.min(pvStep - 1, pvFrames.length - 1)];
      return {
        fen: frame.fen,
        lastMove: frame.lastMove,
        evalCpWhite: activePvSource?.evalCpWhite ?? 0,
        mateWhite: activePvSource?.mateWhite ?? null,
      };
    }
    if (explorationBranch) {
      if (explorationBranch.pendingMove) {
        return {
          fen: explorationBranch.pendingMove.fenAfter,
          lastMove: explorationBranch.pendingMove.lastMove,
          evalCpWhite: activeExplorationStep?.evalAfter.evalCpWhite ?? activeMove?.evalAfterWhiteCp ?? 0,
          mateWhite: activeExplorationStep?.evalAfter.mateWhite ?? activeMove?.mateAfterWhite ?? null,
        };
      }
      if (activeExplorationStep) {
        return {
          fen: activeExplorationStep.fenAfter,
          lastMove: [
            activeExplorationStep.from as cg.Key,
            activeExplorationStep.to as cg.Key,
          ] as [cg.Key, cg.Key],
          evalCpWhite: activeExplorationStep.evalAfter.evalCpWhite,
          mateWhite: activeExplorationStep.evalAfter.mateWhite,
        };
      }
    }
    if (!activeMove) {
      return {
        fen: report.game.startFen,
        lastMove: undefined,
        evalCpWhite: 15,
        mateWhite: null as number | null,
      };
    }
    return {
      fen: activeMove.fenAfter,
      lastMove: [activeMove.from as cg.Key, activeMove.to as cg.Key] as [
        cg.Key,
        cg.Key,
      ],
      evalCpWhite: activeMove.evalAfterWhiteCp,
      mateWhite: activeMove.mateAfterWhite,
    };
  }, [
    report,
    activeMove,
    activePly,
    pvMode,
    pvFrames,
    pvStep,
    activePvSource,
    retryMode,
    retryMoveResult,
    explorationBranch,
    activeExplorationStep,
  ]);

  // Live progressive deepening (10 -> 12 -> ... -> 22) when "Линии" is open or in What-If exploration
  useEffect(() => {
    const shouldStream = showTopLines || Boolean(activeExplorationStep);
    if (
      !shouldStream ||
      !report ||
      analyzing ||
      explorationBranch?.pendingMove
    ) {
      return;
    }
    const targetFen = currentBoardState.fen;
    const controller = new AbortController();

    void streamPositionTopLines(targetFen, {
      maxDepth: 22,
      maxTimeMs: 4500,
      signal: controller.signal,
      onUpdate: ({ depth, lines }) => {
        if (!controller.signal.aborted) {
          setTopLinesState({
            fen: targetFen,
            depth,
            isStreaming: depth < 22,
            lines,
          });
        }
      },
    })
      .then((finalUpdate) => {
        if (!controller.signal.aborted) {
          setTopLinesState((prev) => {
            if (finalUpdate) {
              return {
                fen: targetFen,
                depth: finalUpdate.depth,
                isStreaming: false,
                lines: finalUpdate.lines,
              };
            }
            if (prev && prev.fen === targetFen) {
              return { ...prev, isStreaming: false };
            }
            return prev;
          });
        }
      })
      .catch(() => {
        // ignore abort/engine cancellation errors
      });

    return () => {
      controller.abort();
    };
  }, [
    showTopLines,
    activeExplorationStep,
    report,
    analyzing,
    explorationBranch?.pendingMove,
    currentBoardState.fen,
  ]);

  const liveEvalForBar = useMemo(() => {
    if (
      !retryMode &&
      !pvMode &&
      topLinesState &&
      topLinesState.fen === currentBoardState.fen &&
      topLinesState.lines.length > 0
    ) {
      return {
        evalCpWhite: topLinesState.lines[0].evalCpWhite,
        mateWhite: topLinesState.lines[0].mateWhite,
      };
    }
    return {
      evalCpWhite: currentBoardState.evalCpWhite,
      mateWhite: currentBoardState.mateWhite,
    };
  }, [retryMode, pvMode, topLinesState, currentBoardState]);

  const boardArrows = useMemo<DrawShape[]>(() => {
    if (retryMode || pvMode) return [];
    if (explorationBranch) {
      if (explorationBranch.pendingMove || !activeExplorationStep) return [];
      const shapes: DrawShape[] = [
        {
          orig: activeExplorationStep.from as cg.Key,
          dest: activeExplorationStep.to as cg.Key,
          brush: playedArrowBrush(activeExplorationStep.classification),
        },
      ];
      if (
        showBestArrow &&
        activeExplorationStep.bestMoveUci.length >= 4 &&
        activeExplorationStep.bestMoveUci !== activeExplorationStep.uci
      ) {
        shapes.push({
          orig: activeExplorationStep.bestMoveUci.slice(0, 2) as cg.Key,
          dest: activeExplorationStep.bestMoveUci.slice(2, 4) as cg.Key,
          brush: 'green',
        });
      }
      return shapes;
    }

    if (!activeMove) return [];
    const shapes: DrawShape[] = [
      {
        orig: activeMove.from as cg.Key,
        dest: activeMove.to as cg.Key,
        brush: playedArrowBrush(activeMove.classification),
      },
    ];
    if (
      showBestArrow &&
      activeMove.bestMoveUci.length >= 4 &&
      activeMove.bestMoveUci !== activeMove.uci &&
      [
        'inaccuracy',
        'mistake',
        'miss',
        'blunder',
        'good',
        'excellent',
      ].includes(activeMove.classification)
    ) {
      shapes.push({
        orig: activeMove.bestMoveUci.slice(0, 2) as cg.Key,
        dest: activeMove.bestMoveUci.slice(2, 4) as cg.Key,
        brush: 'green',
      });
    }
    return shapes;
  }, [
    activeMove,
    pvMode,
    retryMode,
    explorationBranch,
    activeExplorationStep,
    showBestArrow,
  ]);

  const activeBoardBadge = useMemo<BoardMoveBadge | null>(() => {
    if (retryMode || pvMode) return null;
    if (explorationBranch) {
      if (explorationBranch.pendingMove || !activeExplorationStep) return null;
      return makeBoardBadge(
        activeExplorationStep.to,
        activeExplorationStep.classification
      );
    }
    if (!activeMove || activeMove.classification === 'good') return null;
    return makeBoardBadge(activeMove.to, activeMove.classification);
  }, [
    retryMode,
    pvMode,
    explorationBranch,
    activeExplorationStep,
    activeMove,
  ]);

  const boardDests = useMemo(() => {
    if (!report || analyzing) return new Map<cg.Key, cg.Key[]>();
    if (retryMode) {
      if (
        !activeMove ||
        retryFeedback?.kind === 'success' ||
        retryFeedback?.kind === 'checking'
      ) {
        return new Map<cg.Key, cg.Key[]>();
      }
      return getLegalDests(activeMove.fenBefore);
    }
    return getLegalDests(currentBoardState.fen);
  }, [
    report,
    analyzing,
    retryMode,
    activeMove,
    retryFeedback?.kind,
    currentBoardState.fen,
  ]);

  const boardTurnColor = useMemo(
    () => getTurnColorFromFen(currentBoardState.fen),
    [currentBoardState.fen]
  );

  const handleRetryMove = useCallback(
    async (orig: cg.Key, dest: cg.Key) => {
      if (!retryMode || !activeMove) return;
      const chess = safeCreateChess(activeMove.fenBefore);
      const isPromo =
        chess.get(orig as Parameters<typeof chess.get>[0])?.type === 'p' &&
        (dest[1] === '8' || dest[1] === '1');
      const moveRes = chess.move({
        from: orig,
        to: dest,
        promotion: isPromo ? 'q' : undefined,
      });
      if (!moveRes) return;

      const playedUci = toUci(moveRes);
      setRetryMoveResult({
        fenAfter: chess.fen(),
        lastMove: [orig, dest],
      });

      if (playedUci === activeMove.bestMoveUci) {
        setRetryFeedback({
          kind: 'success',
          text: `🎉 Отлично! ${moveRes.san} — сильнейший ход движка!`,
        });
        return;
      }

      setRetryFeedback({
        kind: 'checking',
        text: `Проверяем ход ${moveRes.san} движком...`,
      });

      try {
        const ev = await stockfishEngine.analyzePositionMultiPv(
          chess.fen(),
          10,
          1
        );
        const sign = activeMove.side === 'w' ? 1 : -1;
        const bestMoverCp = activeMove.evalBeforeWhiteCp * sign;
        const playedMoverCp = ev.evalCpWhite * sign;
        const diffCp = bestMoverCp - playedMoverCp;

        if (diffCp <= 35) {
          setRetryFeedback({
            kind: 'success',
            text: `🎉 Отличный выбор! ${moveRes.san} практически не уступает лучшему ходу ${activeMove.bestMoveSan}.`,
          });
        } else {
          setRetryFeedback({
            kind: 'try_again',
            text: `${moveRes.san} уступает лучшему продолжению на ${(
              diffCp / 100
            ).toFixed(1)} пешки. Попробуйте найти ещё сильнее!`,
          });
        }
      } catch {
        setRetryFeedback({
          kind: 'try_again',
          text: 'Есть более сильный ход. Попробуйте снова или посмотрите ответ.',
        });
      }
    },
    [retryMode, activeMove]
  );

  const handleExplorationMove = useCallback(
    async (orig: cg.Key, dest: cg.Key) => {
      if (!report || analyzing) return;
      const fenBefore = currentBoardState.fen;
      const chess = safeCreateChess(fenBefore);
      const isPromo =
        chess.get(orig as Parameters<typeof chess.get>[0])?.type === 'p' &&
        (dest[1] === '8' || dest[1] === '1');
      const moveRes = chess.move({
        from: orig,
        to: dest,
        promotion: isPromo ? 'q' : undefined,
      });
      if (!moveRes) return;

      const playedUci = toUci(moveRes);

      // Case A: Matches the next move of the actual game while on the main line
      if (!explorationBranch && !pvMode) {
        const nextGameMove = report.moves[activePly];
        if (nextGameMove && nextGameMove.uci === playedUci) {
          setActivePly(activePly + 1);
          return;
        }
      }

      // Case B: Custom "What-If" Exploration!
      setPvMode(false);
      setPvStep(0);

      explorationAbortRef.current?.abort();
      const controller = new AbortController();
      explorationAbortRef.current = controller;

      const baseMoves = explorationBranch
        ? explorationBranch.moves.slice(0, explorationBranch.activeIndex + 1)
        : [];
      const anchorPly = explorationBranch ? explorationBranch.anchorPly : activePly;

      const knownEvalBefore: PositionEval | null =
        !explorationBranch && !pvMode && activeMove
          ? {
              bestMoveUci: activeMove.bestMoveUci,
              evalCpWhite: activeMove.evalAfterWhiteCp,
              mateWhite: activeMove.mateAfterWhite,
              pvUci: [],
            }
          : explorationBranch && activeExplorationStep
            ? activeExplorationStep.evalAfter
            : null;

      setExplorationBranch({
        anchorPly,
        moves: baseMoves,
        activeIndex: Math.max(0, baseMoves.length - 1),
        pendingMove: {
          fenAfter: chess.fen(),
          lastMove: [orig, dest],
          san: moveRes.san,
          side: moveRes.color,
          moveNumber: chess.moveNumber(),
        },
      });

      try {
        const step = await evaluateSingleExplorationMove({
          fenBefore,
          uciMove: playedUci,
          evalBefore: knownEvalBefore,
          depth: 14,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setExplorationBranch((prev) => {
          if (!prev) return null;
          const updated = [...baseMoves, step];
          return {
            anchorPly: prev.anchorPly,
            moves: updated,
            activeIndex: updated.length - 1,
            pendingMove: null,
          };
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setExplorationBranch((prev) =>
          prev ? { ...prev, pendingMove: null } : null
        );
      }
    },
    [
      report,
      analyzing,
      currentBoardState.fen,
      explorationBranch,
      pvMode,
      activePly,
      activeMove,
      activeExplorationStep,
    ]
  );

  const handleBoardMove = useCallback(
    (orig: cg.Key, dest: cg.Key) => {
      if (retryMode) {
        void handleRetryMove(orig, dest);
      } else {
        void handleExplorationMove(orig, dest);
      }
    },
    [retryMode, handleRetryMove, handleExplorationMove]
  );

  const stepBackExploration = useCallback(() => {
    if (!explorationBranch) return;
    explorationAbortRef.current?.abort();
    if (explorationBranch.activeIndex <= 0 && !explorationBranch.pendingMove) {
      setExplorationBranch(null);
      return;
    }
    if (explorationBranch.pendingMove && explorationBranch.moves.length === 0) {
      setExplorationBranch(null);
      return;
    }
    const nextIdx = explorationBranch.pendingMove
      ? explorationBranch.moves.length - 1
      : explorationBranch.activeIndex - 1;
    if (nextIdx < 0) {
      setExplorationBranch(null);
    } else {
      setExplorationBranch({
        anchorPly: explorationBranch.anchorPly,
        moves: explorationBranch.moves.slice(0, nextIdx + 1),
        activeIndex: nextIdx,
        pendingMove: null,
      });
    }
  }, [explorationBranch]);

  const canRetryActiveMove =
    !explorationBranch &&
    Boolean(activeMove) &&
    ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(
      activeMove!.classification
    );

  // Build move pairs for 2-column desktop move list
  const movePairs = useMemo(() => {
    if (!report) return [];
    const pairs: Array<{
      moveNumber: number;
      white?: ReviewedMove;
      black?: ReviewedMove;
    }> = [];
    for (let i = 0; i < report.moves.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: report.moves[i],
        black: report.moves[i + 1],
      });
    }
    return pairs;
  }, [report]);

  // Active coach card model (normal move vs exploration branch vs start position)
  const coachCard = useMemo(() => {
    if (explorationBranch?.pendingMove) {
      const p = explorationBranch.pendingMove;
      const prefix = p.side === 'w' ? `${p.moveNumber}.` : `${p.moveNumber}...`;
      return {
        isPending: true,
        classification: 'good' as MoveClassification,
        headline: `${prefix} ${p.san} — свой вариант`,
        reason: 'Оцениваю ход движком Stockfish...',
        evalLabel: '...',
        pvSan: [] as string[],
      };
    }
    if (activeExplorationStep) {
      return {
        isPending: false,
        classification: activeExplorationStep.classification,
        headline: activeExplorationStep.headline,
        reason: activeExplorationStep.reason,
        evalLabel: formatEvalLabel(
          activeExplorationStep.evalAfter.evalCpWhite,
          activeExplorationStep.evalAfter.mateWhite
        ),
        pvSan: activeExplorationStep.refutationPvSan,
      };
    }
    if (activeMove) {
      const prefix =
        activeMove.side === 'w'
          ? `${activeMove.moveNumber}.`
          : `${activeMove.moveNumber}...`;
      const isBad = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(
        activeMove.classification
      );
      return {
        isPending: false,
        classification: activeMove.classification,
        headline:
          activeMove.coachHeadline ??
          `${prefix} ${activeMove.san} — ${
            CLASSIFICATION_META[activeMove.classification].label.toLowerCase()
          }`,
        reason: activeMove.coachComment,
        evalLabel: formatEvalLabel(
          activeMove.evalAfterWhiteCp,
          activeMove.mateAfterWhite
        ),
        pvSan: isBad
          ? activeMove.pvSan
          : activeMove.refutationPvSan ?? activeMove.pvSan,
      };
    }
    return null;
  }, [explorationBranch, activeExplorationStep, activeMove]);

  const isInCustomOrPvMode = Boolean(explorationBranch || pvMode);

  const renderCoachBubble = (compact: boolean) => {
    if (!coachCard) {
      return (
        <div
          className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
            compact ? 'px-3 py-2' : 'p-3.5'
          } text-xs text-[var(--text-muted)]`}
        >
          Начальная позиция партии. Нажмите «Далее» или сделайте любой ход на доске.
        </div>
      );
    }

    const meta = CLASSIFICATION_META[coachCard.classification];
    const palette = BADGE_PALETTE[coachCard.classification];

    return (
      <div
        className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
          compact ? 'px-3 py-2' : 'p-3.5'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {/* Emblem / Spinner */}
          <div
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-extrabold shadow-sm"
            style={{
              backgroundColor: coachCard.isPending
                ? 'var(--bg-surface-2)'
                : palette.bgColor,
              color: coachCard.isPending
                ? 'var(--accent)'
                : palette.textColor ?? '#ffffff',
            }}
            title={meta.label}
          >
            {coachCard.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              meta.shortBadge
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="truncate text-xs font-bold text-[var(--text-primary)] sm:text-sm">
                {coachCard.headline}
              </div>
              <span className="shrink-0 rounded-md bg-[var(--bg-deep)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]">
                {coachCard.evalLabel}
              </span>
            </div>

            <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
              {coachCard.reason}
            </p>

            {/* Chip for custom What-If branch */}
            {explorationBranch && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--info-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--info)] ring-1 ring-[var(--info-border)]">
                  Свой вариант (от хода {Math.max(1, Math.ceil(explorationBranch.anchorPly / 2))})
                </span>
                <button
                  type="button"
                  onClick={stepBackExploration}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)]"
                >
                  <Undo2 className="h-3 w-3" />
                  Шаг назад
                </button>
              </div>
            )}

            {/* Interactive PV moves when "Показать" is active */}
            {pvMode && pvFrames.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1 rounded-lg border border-[var(--info-border)] bg-[var(--info-soft)] px-2 py-1 text-[11px]">
                <span className="mr-1 font-semibold text-[var(--info)]">
                  Линия:
                </span>
                {pvFrames.map((f, idx) => (
                  <button
                    key={`${f.san}-${idx}`}
                    type="button"
                    onClick={() => setPvStep(idx + 1)}
                    className={`rounded px-1.5 py-0.5 font-mono transition ${
                      pvStep === idx + 1
                        ? 'bg-[var(--info)] font-bold text-white'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                    }`}
                  >
                    {f.san}
                  </button>
                ))}
              </div>
            )}

            {/* Retry feedback */}
            {retryMode && retryFeedback && (
              <div
                className={`mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                  retryFeedback.kind === 'success'
                    ? 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]'
                    : retryFeedback.kind === 'try_again'
                      ? 'border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning)]'
                      : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                <span>{retryFeedback.text}</span>
                {retryFeedback.kind === 'try_again' && activeMove && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRetryMoveResult(null);
                        setRetryFeedback({
                          kind: 'prompt',
                          text: 'Попробуйте другой ход на доске.',
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Ещё раз
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRetryMode(false);
                        setRetryFeedback(null);
                        setRetryMoveResult(null);
                      }}
                      className="text-[11px] font-semibold underline"
                    >
                      Ответ ({activeMove.bestMoveSan})
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderOverviewPanel = () => {
    if (!report) return null;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 text-center">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">
              ♔ {report.game.headers.white}
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-[var(--text-primary)]">
              {report.white.accuracy.toFixed(1)}%
            </div>
            <div className="mt-1 flex items-center justify-center gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
              <span>~{report.white.estimatedElo} Elo</span>
              <span>·</span>
              <span>ACPL {report.white.acpl}</span>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 text-center">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">
              ♚ {report.game.headers.black}
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-[var(--text-primary)]">
              {report.black.accuracy.toFixed(1)}%
            </div>
            <div className="mt-1 flex items-center justify-center gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
              <span>~{report.black.estimatedElo} Elo</span>
              <span>·</span>
              <span>ACPL {report.black.acpl}</span>
            </div>
          </div>
        </div>

        <EvalGraph
          moves={report.moves}
          activePly={activePly}
          onSelectPly={jumpToPly}
        />

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--text-muted)]">
            Оценка по стадиям партии
          </div>
          <div className="grid grid-cols-3 gap-2">
            {report.phases.map((p) => (
              <div
                key={p.phase}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5 text-center text-xs"
              >
                <div className="font-semibold text-[var(--text-primary)]">
                  {p.label}
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  ♔ {p.whiteVerdict}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  ♚ {p.blackVerdict}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between px-2 text-[11px] font-semibold text-[var(--text-muted)]">
            <span>Категория хода</span>
            <div className="flex w-24 justify-between font-mono">
              <span>Белые</span>
              <span>Чёрные</span>
            </div>
          </div>
          <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)]">
            {BREAKDOWN_ORDER.map((cls) => {
              const meta = CLASSIFICATION_META[cls];
              const wCount = report.white.counts[cls];
              const bCount = report.black.counts[cls];
              if (wCount === 0 && bCount === 0) return null;
              return (
                <div
                  key={cls}
                  className="flex items-center justify-between px-3 py-1.5 text-xs"
                >
                  <span
                    className="inline-flex items-center gap-2 font-medium"
                    style={{ color: meta.colorVar }}
                  >
                    <span className="inline-flex h-5 w-6 items-center justify-center rounded font-mono text-[11px] font-bold">
                      {meta.shortBadge}
                    </span>
                    {meta.label}
                  </span>
                  <div className="flex w-20 justify-between font-mono text-xs font-semibold text-[var(--text-primary)]">
                    <span>{wCount}</span>
                    <span>{bCount}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => jumpToPly(report.keyMomentPlies[0] ?? 1)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2.5 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
        >
          <Play className="h-4 w-4" />
          Начать разбор по ходам
        </button>
      </div>
    );
  };

  const renderTopLinesPanel = () => {
    if (!showTopLines || !report) return null;
    const isMatchingFen = topLinesState?.fen === currentBoardState.fen;
    const lines = isMatchingFen && topLinesState ? topLinesState.lines : [];
    const isLoading = !isMatchingFen || lines.length === 0;
    const isStreaming = Boolean(isMatchingFen && topLinesState?.isStreaming);
    const displayDepth =
      isMatchingFen && topLinesState && topLinesState.depth > 0
        ? topLinesState.depth
        : null;

    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5 text-xs">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-muted)]">
            <Cpu className="h-3.5 w-3.5 text-[var(--accent)]" />
            {displayDepth
              ? `Линии Stockfish 19 · гл. ${displayDepth}`
              : 'Линии Stockfish 19 (Top-3)'}
          </span>
          {(isLoading || isStreaming) && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
          )}
        </div>

        {isLoading && lines.length === 0 ? (
          <div className="py-1 text-[11px] text-[var(--text-muted)]">
            Считаю лучшие продолжения для текущей позиции...
          </div>
        ) : lines.length === 0 ? (
          <div className="py-1 text-[11px] text-[var(--text-muted)]">
            Нет доступных ходов (конец партии).
          </div>
        ) : (
          <div className="space-y-1">
            {lines.map((line) => (
              <button
                key={line.pvIndex}
                type="button"
                disabled={line.firstMoveUci.length < 4}
                onClick={() => {
                  if (line.firstMoveUci.length < 4) return;
                  void handleExplorationMove(
                    line.firstMoveUci.slice(0, 2) as cg.Key,
                    line.firstMoveUci.slice(2, 4) as cg.Key
                  );
                }}
                className="flex w-full items-center gap-2 rounded-lg border border-transparent bg-[var(--bg-surface)] px-2 py-1 text-left transition hover:border-[var(--accent-border)]"
              >
                <span
                  className={`inline-flex w-11 shrink-0 justify-center rounded px-1 py-0.5 font-mono text-[11px] font-bold ${
                    line.evalCpWhite >= 40
                      ? 'bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
                      : line.evalCpWhite <= -40
                        ? 'bg-[#1f2937] text-white'
                        : 'bg-[var(--bg-deep)] text-[var(--text-secondary)]'
                  }`}
                >
                  {line.evalLabel}
                </span>
                <span className="truncate font-mono text-[11px] text-[var(--text-primary)]">
                  {line.pvDisplay || line.firstMoveSan}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderActionButtons = () => {
    if (!report) return null;
    const hasPv = Boolean(coachCard && coachCard.pvSan.length > 0 && !retryMode);

    return (
      <div className="grid grid-cols-4 gap-1.5">
        {/* Показать / Скрыть линию */}
        <button
          type="button"
          disabled={!hasPv}
          onClick={() => {
            if (pvMode) {
              setPvMode(false);
              setPvStep(0);
            } else {
              setPvMode(true);
              setPvStep(1);
            }
          }}
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition disabled:opacity-40 ${
            pvMode
              ? 'border-[var(--info-border)] bg-[var(--info-soft)] text-[var(--info)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-border)]'
          }`}
        >
          <Lightbulb className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{pvMode ? 'Скрыть' : 'Показать'}</span>
        </button>

        {/* Лучшие стрелки */}
        <button
          type="button"
          onClick={() => setShowBestArrow((v) => !v)}
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition ${
            showBestArrow
              ? 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
          }`}
        >
          {showBestArrow ? (
            <Eye className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <EyeOff className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">Лучшие</span>
        </button>

        {/* Повтор */}
        <button
          type="button"
          disabled={!canRetryActiveMove && !retryMode}
          onClick={() => {
            if (!activeMove) return;
            if (retryMode) {
              setRetryMode(false);
              setRetryFeedback(null);
              setRetryMoveResult(null);
            } else {
              setPvMode(false);
              setPvStep(0);
              setRetryMode(true);
              setRetryMoveResult(null);
              setRetryFeedback({
                kind: 'prompt',
                text: `Найдите лучший ход за ${
                  activeMove.side === 'w' ? 'белых' : 'чёрных'
                }!`,
              });
            }
          }}
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition disabled:opacity-35 ${
            retryMode
              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--warning-border)]'
          }`}
        >
          <Target className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{retryMode ? 'Отмена' : 'Повтор'}</span>
        </button>

        {/* Далее или Возобновить */}
        {isInCustomOrPvMode ? (
          <button
            type="button"
            onClick={() => {
              const targetPly = explorationBranch?.anchorPly ?? activePly;
              resetSubModes();
              setActivePly(targetPly);
            }}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#16a34a] px-2 py-2.5 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Возобновить</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={activePly >= report.moves.length}
            onClick={() => jumpToPly(activePly + 1)}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-2 py-2.5 text-xs font-bold text-[var(--accent-contrast)] shadow-sm transition hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <span className="truncate">Далее</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className={`flex flex-col gap-3 lg:h-full lg:gap-0 ${
        !report ? 'lg:overflow-y-auto lg:px-6 lg:py-8' : 'lg:overflow-hidden'
      }`}
    >
      {/* Панель загрузки PGN / URL */}
      {(showInputPanel || !report) && (
        <div
          className={
            report
              ? 'lg:fixed lg:inset-0 lg:z-50 lg:flex lg:items-center lg:justify-center lg:bg-black/65 lg:p-6 lg:backdrop-blur-xs'
              : 'lg:mx-auto lg:w-full lg:max-w-3xl'
          }
        >
          <section className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:max-w-3xl lg:shadow-2xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
                Разбор партии с движком Stockfish
              </h2>
            </div>
            {report && (
              <button
                type="button"
                onClick={() => setShowInputPanel(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
                Скрыть
              </button>
            )}
          </div>

          <textarea
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            rows={4}
            placeholder="Вставьте PGN партии, список ходов (например: 1. e4 c5 2. Nf3 d6...) или ссылку https://lichess.org/xxxxxxxx"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-border)]"
              >
                <FileUp className="h-3.5 w-3.5 text-[var(--accent)]" />
                Загрузить .pgn
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pgn,text/plain"
                onChange={handleFileUpload}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => {
                  setPgnInput(SAMPLE_PGN);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                Пример партии
              </button>

              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSpeedPreset('fast')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    speedPreset === 'fast'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Быстрый · гл. 12
                </button>
                <button
                  type="button"
                  onClick={() => setSpeedPreset('standard')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    speedPreset === 'standard'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Стандарт · гл. 15
                </button>
                <button
                  type="button"
                  onClick={() => setSpeedPreset('deep')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    speedPreset === 'deep'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Глубокий · гл. 18
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {analyzing ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2 text-xs font-semibold text-[var(--danger)]"
                >
                  <X className="h-3.5 w-3.5" />
                  Отменить
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startReview(pgnInput)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
                >
                  <Cpu className="h-3.5 w-3.5" />
                  Начать разбор
                </button>
              )}
            </div>
          </div>

          {analyzing && progress && (
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                  Анализ позиции {progress.currentPly} из {progress.totalPlies}
                </span>
                <span className="font-mono font-semibold text-[var(--accent)]">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-deep)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <p className="mt-3 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
          </section>
        </div>
      )}

      {/* Основной интерфейс разбора */}
      {report && (
        <>
          {/* Компактная верхняя панель на мобильном (1 строка) */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs lg:hidden">
            <button
              type="button"
              onClick={() => setShowInputPanel((v) => !v)}
              className="inline-flex items-center gap-1 font-medium text-[var(--accent)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Новая
            </button>

            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
              <button
                type="button"
                onClick={() => setRightTab('overview')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  rightTab === 'overview'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Обзор
              </button>
              <button
                type="button"
                onClick={() => setRightTab('moves')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  rightTab === 'moves'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Разбор
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowTopLines((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold transition ${
                  showTopLines
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)]'
                }`}
              >
                <ListTree className="h-3 w-3" />
                Линии (3)
              </button>
              <button
                type="button"
                onClick={() =>
                  setOrientation((o) => (o === 'white' ? 'black' : 'white'))
                }
                title="Повернуть доску"
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1 text-[var(--text-secondary)]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
              <span className="hidden rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] min-[420px]:inline">
                гл. {report.depth}
              </span>
            </div>
          </div>

          {/* Мобильный режим: Обзор ИЛИ Одноэкранный Разбор */}
          <div className="flex flex-col gap-2 lg:hidden">
            {rightTab === 'overview' ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                {renderOverviewPanel()}
              </div>
            ) : (
              <>
                {/* 1. Тренер над доской */}
                {renderCoachBubble(true)}
                {renderTopLinesPanel()}

                {/* 2. Доска + EvalBar + накладной значок */}
                <div className="flex items-stretch gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
                  <EvalBar
                    evalCpWhite={liveEvalForBar.evalCpWhite}
                    mateWhite={liveEvalForBar.mateWhite}
                    orientation={orientation}
                  />
                  <div className="min-w-0 flex-1">
                    <ChessBoard
                      fen={currentBoardState.fen}
                      orientation={orientation}
                      playerColor={boardTurnColor}
                      interactive={boardDests.size > 0}
                      movableColor={boardDests.size > 0 ? boardTurnColor : undefined}
                      dests={boardDests}
                      lastMove={currentBoardState.lastMove}
                      autoShapes={boardArrows}
                      moveBadge={activeBoardBadge}
                      onMove={handleBoardMove}
                    />
                  </div>
                </div>

                {/* 3. Горизонтальная лента ходов */}
                <div className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => jumpToPly(activePly - 1)}
                    disabled={activePly === 0}
                    aria-label="Предыдущий ход"
                    className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] disabled:opacity-35"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <div
                    ref={mobileRibbonRef}
                    className="flex flex-1 items-center gap-1 overflow-x-auto py-0.5 font-mono text-xs whitespace-nowrap"
                  >
                    {report.moves.map((m) => {
                      const badge = CLASSIFICATION_META[m.classification];
                      const showMini = [
                        'brilliant',
                        'great',
                        'inaccuracy',
                        'mistake',
                        'miss',
                        'blunder',
                      ].includes(m.classification);
                      return (
                        <button
                          key={m.ply}
                          data-ply={m.ply}
                          type="button"
                          onClick={() => jumpToPly(m.ply)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 transition ${
                            activePly === m.ply && !explorationBranch
                              ? 'bg-[var(--accent-soft)] font-bold text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {m.side === 'w' ? `${m.moveNumber}.` : ''}
                          </span>
                          <span>{m.san}</span>
                          {showMini && (
                            <span
                              className="text-[10px] font-bold"
                              style={{ color: badge.colorVar }}
                            >
                              {badge.shortBadge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {report.keyMomentPlies.length > 0 && (
                    <button
                      type="button"
                      onClick={jumpToNextKeyMoment}
                      title="Следующий ключевой момент"
                      className="shrink-0 rounded-lg bg-[var(--accent-soft)] p-1.5 text-[var(--accent)]"
                    >
                      <Zap className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => jumpToPly(activePly + 1)}
                    disabled={activePly >= report.moves.length}
                    aria-label="Следующий ход"
                    className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* 4. Нижняя панель действий */}
                {renderActionButtons()}
              </>
            )}
          </div>

          {/* Десктопный 2-колоночный режим (Chess.com full-viewport stage) */}
          <div className="hidden h-full w-full overflow-hidden lg:flex">
            {/* Центр: EvalBar + гигантская доска + компактные полосы игроков */}
            <div className="desktop-board-stage flex h-full min-w-0 flex-1 flex-col items-center justify-center px-4 py-2.5">
              <div className="desktop-board-slot-with-eval flex flex-col gap-1.5">
                {/* Верхний игрок */}
                <div className="flex h-8 items-center justify-between gap-2 px-1 text-xs">
                  <div className="flex min-w-0 items-center gap-2 truncate">
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {orientation === 'white'
                        ? `♚ ${report.game.headers.black}`
                        : `♔ ${report.game.headers.white}`}
                    </span>
                    {(orientation === 'white'
                      ? report.game.headers.blackElo
                      : report.game.headers.whiteElo) && (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        (
                        {orientation === 'white'
                          ? report.game.headers.blackElo
                          : report.game.headers.whiteElo}
                        )
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] ring-1 ring-[var(--border-subtle)]">
                      гл. {report.depth}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowInputPanel(true)}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] transition hover:border-[var(--accent-border)]"
                    >
                      Новая партия
                    </button>
                  </div>
                </div>

                {/* Доска + EvalBar без громоздкой рамки */}
                <div className="flex items-stretch gap-2">
                  <EvalBar
                    evalCpWhite={liveEvalForBar.evalCpWhite}
                    mateWhite={liveEvalForBar.mateWhite}
                    orientation={orientation}
                  />
                  <div className="min-w-0 flex-1">
                    <ChessBoard
                      fen={currentBoardState.fen}
                      orientation={orientation}
                      playerColor={boardTurnColor}
                      interactive={boardDests.size > 0}
                      movableColor={boardDests.size > 0 ? boardTurnColor : undefined}
                      dests={boardDests}
                      lastMove={currentBoardState.lastMove}
                      autoShapes={boardArrows}
                      moveBadge={activeBoardBadge}
                      onMove={handleBoardMove}
                    />
                  </div>
                </div>

                {/* Нижний игрок */}
                <div className="flex h-8 items-center justify-between gap-2 px-1 text-xs">
                  <div className="flex min-w-0 items-center gap-2 truncate">
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {orientation === 'white'
                        ? `♔ ${report.game.headers.white}`
                        : `♚ ${report.game.headers.black}`}
                    </span>
                    {(orientation === 'white'
                      ? report.game.headers.whiteElo
                      : report.game.headers.blackElo) && (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        (
                        {orientation === 'white'
                          ? report.game.headers.whiteElo
                          : report.game.headers.blackElo}
                        )
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px]">
                    <span className="text-[var(--text-muted)]">
                      Ход {activePly > 0 ? Math.ceil(activePly / 2) : 0}/
                      {Math.ceil(report.moves.length / 2)}
                    </span>
                    <span className="font-semibold text-[var(--accent)]">
                      {report.game.headers.result}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Пристыкованная правая панель */}
            <aside className="flex h-full w-[390px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] xl:w-[430px]">
              {/* Закреплённый верх панели */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                <div className="flex flex-1 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setRightTab('overview')}
                    className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
                      rightTab === 'overview'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Обзор
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('moves')}
                    className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
                      rightTab === 'moves'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Разбор
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowTopLines((v) => !v)}
                    title="Показать топ-3 линии Stockfish"
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      showTopLines
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <ListTree className="h-3.5 w-3.5" />
                    Линии
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setOrientation((o) => (o === 'white' ? 'black' : 'white'))
                    }
                    title="Перевернуть доску"
                    aria-label="Перевернуть доску"
                    className="inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Прокручиваемое содержимое панели */}
              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
                {rightTab === 'overview' ? (
                  renderOverviewPanel()
                ) : (
                  <>
                    {renderTopLinesPanel()}
                    {renderCoachBubble(false)}
                    <EvalGraph
                      moves={report.moves}
                      activePly={activePly}
                      onSelectPly={jumpToPly}
                      compact
                    />

                    {/* 2-колоночный список ходов */}
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2">
                      <div className="space-y-0.5 font-mono text-xs">
                        {movePairs.map((pair) => (
                          <div
                            key={pair.moveNumber}
                            className="grid grid-cols-[2.2rem_1fr_1fr] items-center gap-1"
                          >
                            <span className="text-right text-[11px] text-[var(--text-muted)]">
                              {pair.moveNumber}.
                            </span>
                            {[pair.white, pair.black].map((m, idx) =>
                              m ? (
                                <button
                                  key={m.ply}
                                  type="button"
                                  onClick={() => jumpToPly(m.ply)}
                                  className={`flex items-center justify-between gap-1 rounded-md px-2 py-1 text-left transition ${
                                    activePly === m.ply && !explorationBranch
                                      ? 'bg-[var(--accent-soft)] font-bold text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                                  }`}
                                >
                                  <span className="truncate">{m.san}</span>
                                  {[
                                    'brilliant',
                                    'great',
                                    'inaccuracy',
                                    'mistake',
                                    'miss',
                                    'blunder',
                                  ].includes(m.classification) && (
                                    <span
                                      className="shrink-0 text-[10px] font-bold"
                                      style={{
                                        color:
                                          CLASSIFICATION_META[m.classification]
                                            .colorVar,
                                      }}
                                    >
                                      {
                                        CLASSIFICATION_META[m.classification]
                                          .shortBadge
                                      }
                                    </span>
                                  )}
                                </button>
                              ) : (
                                <span key={`empty-${pair.moveNumber}-${idx}`} />
                              )
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Закреплённый низ: действия и навигация */}
              <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
                {renderActionButtons()}

                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => jumpToPly(0)}
                      disabled={activePly === 0}
                      aria-label="В начало"
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <ChevronsLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToPly(activePly - 1)}
                      disabled={activePly === 0}
                      aria-label="Предыдущий ход"
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToPly(activePly + 1)}
                      disabled={activePly >= report.moves.length}
                      aria-label="Следующий ход"
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToPly(report.moves.length)}
                      disabled={activePly >= report.moves.length}
                      aria-label="В конец"
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <ChevronsRight className="h-4 w-4" />
                    </button>
                  </div>

                  {report.keyMomentPlies.length > 0 && (
                    <button
                      type="button"
                      onClick={jumpToNextKeyMoment}
                      title="Следующий ключевой момент"
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] transition hover:brightness-95"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Ключевой момент
                    </button>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
