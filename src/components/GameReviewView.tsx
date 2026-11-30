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
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  FileUp,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { safeCreateChess } from '../engine/chessUtils';
import {
  CLASSIFICATION_META,
  extractLichessGameId,
  formatEvalLabel,
  type GameReviewReport,
  type MoveClassification,
  type ReviewedMove,
} from '../engine/gameReviewEngine';
import {
  fetchLichessGamePgnById,
  REVIEW_DEPTH_BY_PRESET,
  runFullGameReview,
  type ReviewProgress,
  type ReviewSpeedPreset,
} from '../engine/gameReviewRunner';
import { getLegalDests, toUci } from '../engine/openingGraph';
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

function playedArrowBrush(cls: MoveClassification): 'green' | 'blue' | 'yellow' | 'red' {
  if (cls === 'brilliant' || cls === 'great' || cls === 'best' || cls === 'excellent') {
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
  const [speedPreset, setSpeedPreset] = useState<ReviewSpeedPreset>('fast');
  const [orientation, setOrientation] = useState<PlayerColor>(
    () => initialRequest?.orientation ?? 'white'
  );
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<GameReviewReport | null>(null);
  const [showInputPanel, setShowInputPanel] = useState<boolean>(true);

  const [activePly, setActivePly] = useState<number>(0);
  const [rightTab, setRightTab] = useState<'overview' | 'moves'>('overview');

  // PV line stepper state
  const [pvMode, setPvMode] = useState<boolean>(false);
  const [pvStep, setPvStep] = useState<number>(0);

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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastHandledRequestIdRef = useRef<string | null>(null);

  const resetSubModes = useCallback(() => {
    setPvMode(false);
    setPvStep(0);
    setRetryMode(false);
    setRetryFeedback(null);
    setRetryMoveResult(null);
  }, []);

  const startReview = useCallback(
    async (rawInput: string, presetOverride?: ReviewSpeedPreset) => {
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
          depth: REVIEW_DEPTH_BY_PRESET[preset],
          onProgress: setProgress,
          signal: controller.signal,
        });

        setReport(result);
        setShowInputPanel(false);
        setActivePly(result.keyMomentPlies[0] ?? (result.moves.length > 0 ? 1 : 0));
        setRightTab('overview');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Не удалось выполнить разбор партии.'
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
    if (!initialRequest || initialRequest.id === lastHandledRequestIdRef.current) {
      return;
    }
    lastHandledRequestIdRef.current = initialRequest.id;
    void startReview(initialRequest.pgn);
  }, [initialRequest, startReview]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const activeMove: ReviewedMove | null = useMemo(() => {
    if (!report || activePly <= 0) return null;
    return report.moves[activePly - 1] ?? null;
  }, [report, activePly]);

  // Keyboard navigation on desktop when report is open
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

  const jumpToPly = (ply: number) => {
    if (!report) return;
    resetSubModes();
    setActivePly(Math.max(0, Math.min(report.moves.length, ply)));
    setRightTab('moves');
  };

  const jumpToNextKeyMoment = () => {
    if (!report || report.keyMomentPlies.length === 0) return;
    const next =
      report.keyMomentPlies.find((p) => p > activePly) ??
      report.keyMomentPlies[0];
    jumpToPly(next);
  };

  // Compute PV frames when pvMode is active
  const pvFrames = useMemo(() => {
    if (!pvMode || !activeMove || activeMove.pvSan.length === 0) return [];
    const chess = safeCreateChess(activeMove.fenBefore);
    const list: Array<{ fen: string; san: string; lastMove: [cg.Key, cg.Key] }> =
      [];
    for (const san of activeMove.pvSan) {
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
  }, [pvMode, activeMove]);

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
          ? ([prevMove.from as cg.Key, prevMove.to as cg.Key] as [cg.Key, cg.Key])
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
        evalCpWhite: activeMove?.evalBeforeWhiteCp ?? 0,
        mateWhite: activeMove?.mateBeforeWhite ?? null,
      };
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
  }, [report, activeMove, activePly, pvMode, pvFrames, pvStep, retryMode, retryMoveResult]);

  const boardArrows = useMemo<DrawShape[]>(() => {
    if (!activeMove || pvMode || retryMode) return [];
    const shapes: DrawShape[] = [
      {
        orig: activeMove.from as cg.Key,
        dest: activeMove.to as cg.Key,
        brush: playedArrowBrush(activeMove.classification),
      },
    ];
    if (
      activeMove.bestMoveUci.length >= 4 &&
      activeMove.bestMoveUci !== activeMove.uci &&
      ['inaccuracy', 'mistake', 'miss', 'blunder', 'good', 'excellent'].includes(
        activeMove.classification
      )
    ) {
      shapes.push({
        orig: activeMove.bestMoveUci.slice(0, 2) as cg.Key,
        dest: activeMove.bestMoveUci.slice(2, 4) as cg.Key,
        brush: 'green',
      });
    }
    return shapes;
  }, [activeMove, pvMode, retryMode]);

  const retryDests = useMemo(() => {
    if (
      !retryMode ||
      !activeMove ||
      retryFeedback?.kind === 'success' ||
      retryFeedback?.kind === 'checking'
    ) {
      return new Map<cg.Key, cg.Key[]>();
    }
    return getLegalDests(activeMove.fenBefore);
  }, [retryMode, activeMove, retryFeedback?.kind]);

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
          text: `Есть более сильный ход. Попробуйте снова или посмотрите ответ.`,
        });
      }
    },
    [retryMode, activeMove]
  );

  const canRetryActiveMove =
    Boolean(activeMove) &&
    ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(
      activeMove!.classification
    );

  // Build move pairs for 2-column move list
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

  return (
    <div className="flex flex-col gap-4">
      {/* Панель загрузки PGN / URL */}
      {(showInputPanel || !report) && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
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
                  Быстрый · гл. 11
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
                  Глубокий · гл. 15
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
      )}

      {/* Основной интерфейс разбора */}
      {report && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,540px)_1fr] lg:gap-6">
          {/* Левая колонка: игроки, EvalBar + доска, навигация, график */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
              <div className="flex items-center gap-2 truncate">
                <span className="font-semibold text-[var(--text-primary)]">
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
              <div className="flex items-center gap-2">
                <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                  гл. {report.depth}
                </span>
                {!showInputPanel && (
                  <button
                    type="button"
                    onClick={() => setShowInputPanel(true)}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent-border)]"
                  >
                    Новая партия
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-stretch gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
              <EvalBar
                evalCpWhite={currentBoardState.evalCpWhite}
                mateWhite={currentBoardState.mateWhite}
                orientation={orientation}
              />
              <div className="min-w-0 flex-1">
                <ChessBoard
                  fen={currentBoardState.fen}
                  orientation={orientation}
                  playerColor={
                    retryMode && activeMove
                      ? activeMove.side === 'w'
                        ? 'white'
                        : 'black'
                      : orientation
                  }
                  interactive={retryDests.size > 0}
                  movableColor={
                    retryDests.size > 0 && activeMove
                      ? activeMove.side === 'w'
                        ? 'white'
                        : 'black'
                      : undefined
                  }
                  dests={retryDests}
                  lastMove={currentBoardState.lastMove}
                  autoShapes={boardArrows}
                  onMove={(orig, dest) => {
                    void handleRetryMove(orig, dest);
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2 truncate">
                <span className="font-semibold text-[var(--text-primary)]">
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
              <span className="font-mono text-[11px] text-[var(--accent)]">
                {report.game.headers.result}
              </span>
            </div>

            {/* Навигация */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => jumpToPly(0)}
                  disabled={activePly === 0}
                  aria-label="В начало"
                  className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-35"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPly(activePly - 1)}
                  disabled={activePly === 0}
                  aria-label="Предыдущий ход"
                  className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPly(activePly + 1)}
                  disabled={activePly >= report.moves.length}
                  aria-label="Следующий ход"
                  className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPly(report.moves.length)}
                  disabled={activePly >= report.moves.length}
                  aria-label="В конец"
                  className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-35"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setOrientation((o) => (o === 'white' ? 'black' : 'white'))
                  }
                  title="Повернуть доску"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Перевернуть</span>
                </button>

                {report.keyMomentPlies.length > 0 && (
                  <button
                    type="button"
                    onClick={jumpToNextKeyMoment}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] transition hover:brightness-95"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Ключевой момент
                  </button>
                )}
              </div>
            </div>

            <EvalGraph
              moves={report.moves}
              activePly={activePly}
              onSelectPly={jumpToPly}
            />
          </div>

          {/* Правая колонка: Обзор / Разбор */}
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1">
              <button
                type="button"
                onClick={() => setRightTab('overview')}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
                  rightTab === 'overview'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Обзор партии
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
                Разбор и тренер
              </button>
            </div>

            {rightTab === 'overview' ? (
              <div className="space-y-4">
                {/* Карточки точности */}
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

                {/* Фазы партии */}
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

                {/* Таблица классификаций */}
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
                  onClick={() => {
                    jumpToPly(report.keyMomentPlies[0] ?? 1);
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2.5 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
                >
                  <Play className="h-4 w-4" />
                  Начать разбор по ходам
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Карточка тренера */}
                {activeMove ? (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold"
                          style={{
                            color:
                              CLASSIFICATION_META[activeMove.classification]
                                .colorVar,
                            backgroundColor:
                              CLASSIFICATION_META[activeMove.classification]
                                .bgVar,
                            borderColor:
                              CLASSIFICATION_META[activeMove.classification]
                                .borderVar,
                          }}
                        >
                          {
                            CLASSIFICATION_META[activeMove.classification]
                              .shortBadge
                          }{' '}
                          {CLASSIFICATION_META[activeMove.classification].label}
                        </span>
                        <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                          {activeMove.side === 'w'
                            ? `${activeMove.moveNumber}.`
                            : `${activeMove.moveNumber}...`}{' '}
                          {activeMove.san}
                        </span>
                      </div>

                      <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                        {formatEvalLabel(
                          activeMove.evalAfterWhiteCp,
                          activeMove.mateAfterWhite
                        )}
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)]">
                      {activeMove.coachComment}
                    </p>

                    {/* Кнопки лучшей линии и Retry */}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {activeMove.pvSan.length > 0 && !retryMode && (
                        <button
                          type="button"
                          onClick={() => {
                            if (pvMode) {
                              setPvMode(false);
                              setPvStep(0);
                            } else {
                              setPvMode(true);
                              setPvStep(1);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                            pvMode
                              ? 'border-[var(--info-border)] bg-[var(--info-soft)] text-[var(--info)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-border)]'
                          }`}
                        >
                          <Play className="h-3.5 w-3.5" />
                          {pvMode ? 'Выйти из линии' : 'Показать лучшую линию'}
                        </button>
                      )}

                      {canRetryActiveMove && (
                        <button
                          type="button"
                          onClick={() => {
                            if (retryMode) {
                              setRetryMode(false);
                              setRetryFeedback(null);
                              setRetryMoveResult(null);
                            } else {
                              setPvMode(false);
                              setRetryMode(true);
                              setRetryMoveResult(null);
                              setRetryFeedback({
                                kind: 'prompt',
                                text: `Сделайте на доске лучший ход за ${
                                  activeMove.side === 'w' ? 'белых' : 'чёрных'
                                }!`,
                              });
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                            retryMode
                              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning)] hover:brightness-95'
                          }`}
                        >
                          <Target className="h-3.5 w-3.5" />
                          {retryMode ? 'Отменить повтор' : 'Попробовать снова'}
                        </button>
                      )}
                    </div>

                    {/* Шаги PV-линии */}
                    {pvMode && pvFrames.length > 0 && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-[var(--info-border)] bg-[var(--info-soft)] px-2.5 py-1.5 text-xs">
                        <span className="truncate font-mono text-[var(--info)]">
                          Линия: {activeMove.pvSan.join(' ')}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={pvStep <= 1}
                            onClick={() => setPvStep((s) => Math.max(1, s - 1))}
                            className="rounded p-1 text-[var(--info)] disabled:opacity-35"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <span className="font-mono text-[11px] text-[var(--info)]">
                            {pvStep}/{pvFrames.length}
                          </span>
                          <button
                            type="button"
                            disabled={pvStep >= pvFrames.length}
                            onClick={() =>
                              setPvStep((s) => Math.min(pvFrames.length, s + 1))
                            }
                            className="rounded p-1 text-[var(--info)] disabled:opacity-35"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Обратная связь Retry */}
                    {retryMode && retryFeedback && (
                      <div
                        className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                          retryFeedback.kind === 'success'
                            ? 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]'
                            : retryFeedback.kind === 'try_again'
                              ? 'border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning)]'
                              : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        }`}
                      >
                        <span>{retryFeedback.text}</span>
                        {retryFeedback.kind === 'try_again' && (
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
                              Показать ответ ({activeMove.bestMoveSan})
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3.5 text-xs text-[var(--text-muted)]">
                    Начальная позиция партии. Нажмите «▶» или выберите ход ниже.
                  </div>
                )}

                {/* 2-колоночный список ходов */}
                <div className="max-h-72 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2">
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
                                activePly === m.ply
                                  ? 'bg-[var(--accent-soft)] font-bold text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                              }`}
                            >
                              <span className="truncate">{m.san}</span>
                              {['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(
                                m.classification
                              ) && (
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
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
