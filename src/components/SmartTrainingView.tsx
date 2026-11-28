import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Brain,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flame,
  HelpCircle,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Rating } from 'ts-fsrs';
import { ChessBoard } from './ChessBoard';
import { MnemonicNoteBox } from './MnemonicNoteBox';
import {
  QG_ALL_DECISION_IDS,
  QG_BRANCHES,
  QG_COLD_START_MAP,
  QG_NODES,
} from '../data/queensGambitRepertoire';
import {
  computeAutoRating,
  formatLatencySeconds,
  formatRatingBadgeRussian,
  playMoveSound,
} from '../engine/cognitiveEngine';
import {
  diagnoseUnexpectedMove,
  PLAYABLE_THRESHOLD_CP,
  STRONG_EQUIVALENT_CP,
} from '../engine/moveDiagnostics';
import { evaluateWhiteMove, getLegalDests } from '../engine/openingGraph';
import {
  computeStreakStats,
  loadTrainingStrictness,
  saveTrainingStrictness,
} from '../engine/profileStore';
import {
  getMasteryStats,
  gradeNodeWithFsrs,
} from '../engine/progressStore';
import {
  buildTrainingSession,
  buildWeakSpotSession,
  createSessionState,
  getSessionSummary,
  submitSessionCardOutcome,
  type SessionState,
} from '../engine/sessionQueue';
import type {
  ProgressMap,
  TrainingStrictness,
  UserProfile,
} from '../types/opening';

export interface SmartTrainingViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onSaveNote: (nodeId: string, text: string) => void;
  onRecordActivity: (delta: { reviews?: number; correct?: number }) => void;
  muted: boolean;
  targetedWeakIds?: string[] | null;
  onClearTargetedWeak?: () => void;
}

type CardUiState =
  | { kind: 'animating-entry' }
  | { kind: 'awaiting-move' }
  | { kind: 'checking'; playedSan: string }
  | {
      kind: 'good_alt';
      playedSan: string;
      attemptCount: number;
      note?: string;
    }
  | {
      kind: 'refutation';
      playedSan: string;
      refutationSan: string;
      reason: string;
    }
  | {
      kind: 'solved';
      badgeText: string;
      isTeachStep: boolean;
      flexibleAccepted?: { playedSan: string; expectedSan: string };
    };

function getCheckColor(fen: string): cg.Color | false {
  const chess = new Chess(fen);
  if (!chess.inCheck()) return false;
  return chess.turn() === 'w' ? 'white' : 'black';
}

export function SmartTrainingView({
  progress,
  onProgressChange,
  profile,
  onSaveNote,
  onRecordActivity,
  muted,
  targetedWeakIds,
  onClearTargetedWeak,
}: SmartTrainingViewProps) {
  const [strictness, setStrictness] = useState<TrainingStrictness>(() =>
    loadTrainingStrictness()
  );
  const [session, setSession] = useState<SessionState>(() =>
    createSessionState(
      targetedWeakIds && targetedWeakIds.length > 0
        ? buildWeakSpotSession({
            weakNodeIds: targetedWeakIds,
            allNodeIds: QG_ALL_DECISION_IDS,
            progress,
            coldStartMap: QG_COLD_START_MAP,
          })
        : buildTrainingSession({
            allNodeIds: QG_ALL_DECISION_IDS,
            progress,
            coldStartMap: QG_COLD_START_MAP,
          })
    )
  );
  const initialCtx = session.currentCard
    ? QG_COLD_START_MAP[session.currentCard.nodeId]
    : undefined;
  const [showBranchLabel, setShowBranchLabel] = useState<boolean>(false);
  const [boardFen, setBoardFen] = useState<string>(
    initialCtx?.preBlackFen ?? ''
  );
  const [lastMove, setLastMove] = useState<[cg.Key, cg.Key] | undefined>(
    initialCtx
      ? [
          initialCtx.preBlackLastMove[0] as cg.Key,
          initialCtx.preBlackLastMove[1] as cg.Key,
        ]
      : undefined
  );
  const [cardState, setCardState] = useState<CardUiState>({
    kind: 'animating-entry',
  });
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [goodAltAttempts, setGoodAltAttempts] = useState<number>(0);
  const [hadMistakeInCard, setHadMistakeInCard] = useState<boolean>(false);
  const [usedHintInCard, setUsedHintInCard] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [refutationArrow, setRefutationArrow] = useState<DrawShape | null>(null);

  const timerStartRef = useRef<number>(0);
  const pauseStartedAtRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const mutedRef = useRef<boolean>(muted);
  const checkTokenRef = useRef<number>(0);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(fn, delayMs);
    timersRef.current.push(id);
  }, []);

  const pauseTimer = useCallback(() => {
    if (pauseStartedAtRef.current === null) {
      pauseStartedAtRef.current = Date.now();
    }
  }, []);

  const resumeTimer = useCallback(() => {
    if (pauseStartedAtRef.current !== null && timerStartRef.current > 0) {
      timerStartRef.current += Date.now() - pauseStartedAtRef.current;
      pauseStartedAtRef.current = null;
    }
  }, []);

  const preparePreBlackState = useCallback(
    (nodeId: string | undefined) => {
      clearTimers();
      checkTokenRef.current += 1;
      pauseStartedAtRef.current = null;
      if (!nodeId) return;
      const ctx = QG_COLD_START_MAP[nodeId];
      if (!ctx) return;

      setBoardFen(ctx.preBlackFen);
      setLastMove([
        ctx.preBlackLastMove[0] as cg.Key,
        ctx.preBlackLastMove[1] as cg.Key,
      ]);
      setCardState({ kind: 'animating-entry' });
      setHintLevel(0);
      setGoodAltAttempts(0);
      setHadMistakeInCard(false);
      setUsedHintInCard(false);
      setElapsedMs(0);
      setRefutationArrow(null);
    },
    [clearTimers]
  );

  const currentCard = session.currentCard;
  const currentNode = currentCard ? QG_NODES[currentCard.nodeId] : undefined;
  const currentColdCtx = currentCard
    ? QG_COLD_START_MAP[currentCard.nodeId]
    : undefined;

  const activeCardKey = currentCard
    ? `${currentCard.nodeId}:${currentCard.phase}:${session.completedCards}:${session.totalAttempts}`
    : 'done';

  useEffect(() => {
    if (!currentCard) return;
    const ctx = QG_COLD_START_MAP[currentCard.nodeId];
    if (!ctx) return;

    schedule(() => {
      setBoardFen(ctx.targetFen);
      setLastMove([ctx.blackMoveFrom as cg.Key, ctx.blackMoveTo as cg.Key]);
      setCardState({ kind: 'awaiting-move' });
      timerStartRef.current = Date.now();
      pauseStartedAtRef.current = null;
      playMoveSound('move', mutedRef.current);
    }, 250);

    return () => clearTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCardKey]);

  useEffect(() => {
    if (cardState.kind !== 'awaiting-move' && cardState.kind !== 'good_alt') {
      return;
    }
    const id = window.setInterval(() => {
      if (timerStartRef.current > 0 && pauseStartedAtRef.current === null) {
        setElapsedMs(Date.now() - timerStartRef.current);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [cardState.kind]);

  const handleToggleStrictness = (next: TrainingStrictness) => {
    setStrictness(next);
    saveTrainingStrictness(next);
  };

  const handleAdvanceNext = useCallback(() => {
    if (cardState.kind !== 'solved' || !currentCard) return;
    const finalLatency = elapsedMs;
    const isTeachStep = cardState.isTeachStep;
    const passedCleanly = !hadMistakeInCard && !usedHintInCard;

    const nextSession = submitSessionCardOutcome(session, {
      passedCleanly,
      isTeachStep,
      latencyMs: finalLatency,
    });
    setSession(nextSession);
    preparePreBlackState(nextSession.currentCard?.nodeId);
  }, [
    cardState,
    currentCard,
    elapsedMs,
    hadMistakeInCard,
    usedHintInCard,
    session,
    preparePreBlackState,
  ]);

  useEffect(() => {
    if (cardState.kind !== 'solved') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleAdvanceNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cardState.kind, handleAdvanceNext]);

  const handleStartNewSession = useCallback(() => {
    clearTimers();
    onClearTargetedWeak?.();
    const cards = buildTrainingSession({
      allNodeIds: QG_ALL_DECISION_IDS,
      progress,
      coldStartMap: QG_COLD_START_MAP,
    });
    const nextSession = createSessionState(cards);
    setSession(nextSession);
    preparePreBlackState(nextSession.currentCard?.nodeId);
  }, [clearTimers, onClearTargetedWeak, progress, preparePreBlackState]);

  const acceptFlexibleAlternative = useCallback(
    (playedSan: string, afterMoveFen: string, orig: cg.Key, dest: cg.Key) => {
      if (!currentCard || !currentNode) return;
      const latencyMs =
        timerStartRef.current > 0
          ? Math.max(0, Date.now() - timerStartRef.current)
          : elapsedMs;
      setElapsedMs(latencyMs);
      setBoardFen(afterMoveFen);
      setLastMove([orig, dest]);
      playMoveSound('success', mutedRef.current);

      const graded = gradeNodeWithFsrs(
        progress,
        currentCard.nodeId,
        Rating.Good,
        latencyMs
      );
      onProgressChange(graded.nextProgress);
      onRecordActivity({ reviews: 1, correct: 1 });

      setCardState({
        kind: 'solved',
        isTeachStep: currentCard.phase === 'teach',
        badgeText: formatRatingBadgeRussian(Rating.Good, latencyMs, graded.dueIso),
        flexibleAccepted: {
          playedSan,
          expectedSan: currentNode.expectedMove?.san ?? '',
        },
      });
    },
    [currentCard, currentNode, elapsedMs, progress, onProgressChange, onRecordActivity]
  );

  const handleGoodAlternativeStrict = useCallback(
    (playedSan: string, afterMoveFen: string, orig: cg.Key, dest: cg.Key, note?: string) => {
      if (!currentColdCtx) return;
      const preFen = currentColdCtx.targetFen;
      const preLast: [cg.Key, cg.Key] = [
        currentColdCtx.blackMoveFrom as cg.Key,
        currentColdCtx.blackMoveTo as cg.Key,
      ];
      const nextAttempts = goodAltAttempts + 1;
      setGoodAltAttempts(nextAttempts);

      pauseTimer();
      setBoardFen(afterMoveFen);
      setLastMove([orig, dest]);
      setCardState({
        kind: 'good_alt',
        playedSan,
        attemptCount: nextAttempts,
        note,
      });

      schedule(() => {
        setBoardFen(preFen);
        setLastMove(preLast);
        resumeTimer();
      }, 420);
    },
    [currentColdCtx, goodAltAttempts, pauseTimer, resumeTimer, schedule]
  );

  const handleMove = useCallback(
    (orig: cg.Key, dest: cg.Key) => {
      if (!currentCard || !currentNode || !currentColdCtx) return;
      if (
        cardState.kind !== 'awaiting-move' &&
        cardState.kind !== 'good_alt'
      ) {
        return;
      }

      const evaluation = evaluateWhiteMove(currentNode, boardFen, orig, dest);
      if (evaluation.kind === 'illegal') return;

      // Step A: Matches expectedMove
      if (evaluation.kind === 'expected') {
        const latencyMs =
          timerStartRef.current > 0
            ? Math.max(0, Date.now() - timerStartRef.current)
            : elapsedMs;
        setElapsedMs(latencyMs);
        setBoardFen(evaluation.nextFen);
        setLastMove(evaluation.lastMove);
        playMoveSound('success', mutedRef.current);

        const isTeachStep = currentCard.phase === 'teach';

        if (isTeachStep) {
          onRecordActivity({ reviews: 1, correct: 1 });
          setCardState({
            kind: 'solved',
            isTeachStep: true,
            badgeText:
              'Запомнили идею — проверим без подсказок через несколько позиций (Zero-Echo)',
          });
          return;
        }

        const rating = computeAutoRating({
          hadMistake: hadMistakeInCard,
          usedHint: usedHintInCard,
          latencyMs,
        });

        const graded = gradeNodeWithFsrs(
          progress,
          currentCard.nodeId,
          rating,
          latencyMs
        );
        onProgressChange(graded.nextProgress);
        onRecordActivity({
          reviews: 1,
          correct: !hadMistakeInCard && !usedHintInCard ? 1 : 0,
        });

        setCardState({
          kind: 'solved',
          isTeachStep: false,
          badgeText: formatRatingBadgeRussian(
            rating,
            latencyMs,
            graded.dueIso
          ),
        });
        return;
      }

      // Step B1: Curated commonMistake
      if (evaluation.kind === 'mistake') {
        setHadMistakeInCard(true);
        setBoardFen(evaluation.afterMistakeFen);
        setLastMove(evaluation.mistakeLastMove);
        setRefutationArrow(null);
        playMoveSound('capture', mutedRef.current);

        schedule(() => {
          setBoardFen(evaluation.afterRefutationFen);
          setLastMove([evaluation.refutationOrig, evaluation.refutationDest]);
          setRefutationArrow({
            orig: evaluation.refutationOrig,
            dest: evaluation.refutationDest,
            brush: 'red',
          });
          playMoveSound('error', mutedRef.current);
          setCardState({
            kind: 'refutation',
            playedSan: evaluation.san,
            refutationSan: evaluation.refutationSan,
            reason: evaluation.reason,
          });
        }, 400);
        return;
      }

      // Step B2: Curated bookAlternative
      if (evaluation.kind === 'book_alternative') {
        if (strictness === 'flexible') {
          acceptFlexibleAlternative(
            evaluation.san,
            evaluation.afterMoveFen,
            orig,
            dest
          );
          return;
        }
        handleGoodAlternativeStrict(
          evaluation.san,
          evaluation.afterMoveFen,
          orig,
          dest,
          evaluation.note
        );
        return;
      }

      // Step C: Live Stockfish Diagnostics
      const token = ++checkTokenRef.current;
      const preFen = currentColdCtx.targetFen;
      const threshold =
        strictness === 'flexible' ? STRONG_EQUIVALENT_CP : PLAYABLE_THRESHOLD_CP;

      pauseTimer();
      setBoardFen(evaluation.afterMoveFen);
      setLastMove([orig, dest]);
      setCardState({ kind: 'checking', playedSan: evaluation.san });

      void diagnoseUnexpectedMove(
        preFen,
        evaluation.afterMoveFen,
        currentNode.expectedMove?.san,
        threshold
      ).then((diag) => {
        if (checkTokenRef.current !== token) return;

        if (diag.kind === 'alternative') {
          if (strictness === 'flexible' && diag.tier === 'strong_equivalent') {
            resumeTimer();
            acceptFlexibleAlternative(
              evaluation.san,
              evaluation.afterMoveFen,
              orig,
              dest
            );
            return;
          }

          resumeTimer();
          handleGoodAlternativeStrict(
            evaluation.san,
            evaluation.afterMoveFen,
            orig,
            dest
          );
          return;
        }

        // Real Mistake: FSRS Again + live Stockfish refutation playback
        resumeTimer();
        setHadMistakeInCard(true);
        const dropText = (diag.evalDropCp / 100).toFixed(1);
        const refSan = diag.refutationSan ?? 'ответ движка';

        schedule(() => {
          if (checkTokenRef.current !== token) return;
          if (
            diag.afterRefutationFen &&
            diag.refutationOrig &&
            diag.refutationDest
          ) {
            setBoardFen(diag.afterRefutationFen);
            setLastMove([diag.refutationOrig, diag.refutationDest]);
            setRefutationArrow({
              orig: diag.refutationOrig,
              dest: diag.refutationDest,
              brush: 'red',
            });
          }
          playMoveSound('error', mutedRef.current);
          setCardState({
            kind: 'refutation',
            playedSan: evaluation.san,
            refutationSan: refSan,
            reason: `Опровержение движка: ${refSan} · Оценка упала на -${dropText}`,
          });
        }, 350);
      });
    },
    [
      currentCard,
      currentNode,
      currentColdCtx,
      cardState.kind,
      boardFen,
      elapsedMs,
      hadMistakeInCard,
      usedHintInCard,
      progress,
      strictness,
      onProgressChange,
      onRecordActivity,
      schedule,
      pauseTimer,
      resumeTimer,
      acceptFlexibleAlternative,
      handleGoodAlternativeStrict,
    ]
  );

  const handleTryAgain = useCallback(() => {
    if (!currentColdCtx) return;
    clearTimers();
    checkTokenRef.current += 1;
    pauseStartedAtRef.current = null;
    setBoardFen(currentColdCtx.targetFen);
    setLastMove([
      currentColdCtx.blackMoveFrom as cg.Key,
      currentColdCtx.blackMoveTo as cg.Key,
    ]);
    setRefutationArrow(null);
    setCardState({ kind: 'awaiting-move' });
  }, [clearTimers, currentColdCtx]);

  const handleHint = useCallback(() => {
    setUsedHintInCard(true);
    setHintLevel((prev) => (prev < 2 ? ((prev + 1) as 0 | 1 | 2) : 2));
  }, []);

  const masteryStats = useMemo(
    () => getMasteryStats(progress, QG_ALL_DECISION_IDS),
    [progress]
  );

  const streakStats = useMemo(() => computeStreakStats(profile), [profile]);

  const dests = useMemo(() => {
    if (
      !boardFen ||
      !currentCard ||
      (cardState.kind !== 'awaiting-move' && cardState.kind !== 'good_alt')
    ) {
      return new Map<cg.Key, cg.Key[]>();
    }
    const chess = new Chess(boardFen);
    if (chess.turn() !== 'w') return new Map<cg.Key, cg.Key[]>();
    return getLegalDests(boardFen);
  }, [boardFen, currentCard, cardState.kind]);

  const turnColor: cg.Color = useMemo(() => {
    if (!boardFen) return 'white';
    return new Chess(boardFen).turn() === 'w' ? 'white' : 'black';
  }, [boardFen]);

  const checkColor = useMemo(
    () => (boardFen ? getCheckColor(boardFen) : false),
    [boardFen]
  );

  const autoShapes = useMemo<DrawShape[]>(() => {
    if (!currentNode || !currentCard) return [];
    if (cardState.kind === 'refutation' && refutationArrow) {
      return [refutationArrow];
    }

    const shapes: DrawShape[] = [];
    const showConceptVisuals =
      currentCard.phase === 'teach' ||
      cardState.kind === 'solved' ||
      hintLevel === 2;

    if (showConceptVisuals) {
      if (currentNode.arrows) {
        for (const arrow of currentNode.arrows) {
          shapes.push({
            orig: arrow.orig as cg.Key,
            dest: arrow.dest as cg.Key,
            brush: arrow.brush,
          });
        }
      }
      if (currentNode.highlights) {
        for (const hl of currentNode.highlights) {
          shapes.push({
            orig: hl.square as cg.Key,
            brush: hl.brush,
          });
        }
      }
    }

    if (
      currentCard.phase !== 'teach' &&
      cardState.kind !== 'solved' &&
      currentNode.expectedMove
    ) {
      const orig = currentNode.expectedMove.uci.slice(0, 2) as cg.Key;
      const dest = currentNode.expectedMove.uci.slice(2, 4) as cg.Key;
      if (hintLevel === 1 || goodAltAttempts >= 2) {
        shapes.push({ orig, brush: 'yellow' });
      }
      if (hintLevel === 2) {
        shapes.push({ orig, dest, brush: 'green' });
      }
    }

    return shapes;
  }, [
    currentNode,
    currentCard,
    cardState.kind,
    refutationArrow,
    hintLevel,
    goodAltAttempts,
  ]);

  const sessionSummary = useMemo(() => getSessionSummary(session), [session]);
  const weakestBranchName = useMemo(() => {
    if (!sessionSummary.weakestBranchId) return null;
    return (
      QG_BRANCHES.find((b) => b.id === sessionSummary.weakestBranchId)
        ?.shortName ?? null
    );
  }, [sessionSummary.weakestBranchId]);

  const sessionTotalDisplay = Math.max(
    session.totalInitialCards,
    session.completedCards +
      session.mainQueue.length +
      session.pendingEchoQueue.length +
      (currentCard ? 1 : 0)
  );
  const sessionProgressPct =
    sessionTotalDisplay > 0
      ? Math.round((session.completedCards / sessionTotalDisplay) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Панель статистики сессии + серия */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-400">К повторению</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-amber-300">
            {masteryStats.dueCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-400">Новые</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-sky-300">
            {masteryStats.newCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-400">Закреплено</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-emerald-300">
            {masteryStats.masteredCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-400">Zero-Echo</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-violet-300">
            {session.pendingEchoQueue.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-400">Серия / Цель</div>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-sm font-bold">
            <span className="inline-flex items-center gap-1 text-amber-400">
              <Flame className="h-3.5 w-3.5" />
              {streakStats.currentStreak}д
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-200">
              {streakStats.todayReviews}/{streakStats.dailyGoal}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-medium text-slate-400">Сессия</div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-amber-400 transition-all duration-300"
                style={{ width: `${sessionProgressPct}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleStartNewSession}
            title="Начать новую сессию"
            className="rounded-lg border border-slate-700 bg-slate-800/90 p-2 text-slate-300 transition hover:border-amber-500/50 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Переключатель строгости проверки */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/60 px-3.5 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
          <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
          Проверка ходов:
        </span>
        <div
          role="group"
          aria-label="Строгость проверки"
          className="inline-flex rounded-lg border border-slate-800 bg-slate-950/80 p-0.5"
        >
          <button
            type="button"
            onClick={() => handleToggleStrictness('strict')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              strictness === 'strict'
                ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Строго по репертуару
          </button>
          <button
            type="button"
            onClick={() => handleToggleStrictness('flexible')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              strictness === 'flexible'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Гибкий (по смыслу)
          </button>
        </div>
      </div>

      {/* Итоговый экран сессии */}
      {!currentCard || !currentNode || !currentColdCtx ? (
        <section className="mx-auto w-full max-w-2xl rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-6 shadow-2xl shadow-black/40 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/35">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                Сессия завершена!
              </h2>
              <p className="text-xs text-slate-400">
                Все позиции пройдены через интервальное закрепление и буфер Zero-Echo.
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Точность ответов</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {sessionSummary.accuracyPct}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Среднее время</div>
              <div className="mt-1 font-mono text-2xl font-bold text-sky-300">
                {formatLatencySeconds(sessionSummary.avgLatencyMs)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs text-slate-400">Вышло из Zero-Echo</div>
              <div className="mt-1 font-mono text-2xl font-bold text-violet-300">
                {sessionSummary.echoGraduatedCount}
              </div>
            </div>
          </div>

          {weakestBranchName && (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/25 px-4 py-3 text-sm text-amber-200">
              Зона внимания: <strong className="font-semibold">{weakestBranchName}</strong> —
              алгоритм FSRS вернёт эти позиции раньше.
            </div>
          )}

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={handleStartNewSession}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-amber-400"
            >
              <Sparkles className="h-4 w-4" />
              Ещё сессию
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,540px)_1fr] lg:gap-8">
          {/* Доска */}
          <div className="mx-auto w-full max-w-[540px]">
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-2.5 shadow-2xl shadow-black/40 sm:p-3">
              <ChessBoard
                fen={boardFen || currentColdCtx.targetFen}
                orientation="white"
                turnColor={turnColor}
                movableColor={dests.size > 0 ? 'white' : undefined}
                dests={dests}
                lastMove={lastMove}
                check={checkColor}
                autoShapes={autoShapes}
                onMove={handleMove}
              />

              <div className="mt-2.5 flex items-center justify-between px-1 text-xs text-slate-400">
                <span>
                  Ход {currentColdCtx.moveNumber} ·{' '}
                  <strong className="text-slate-200">Ход белых</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                  <Clock className="h-3 w-3 text-slate-500" />
                  {formatLatencySeconds(elapsedMs)}
                </span>
              </div>
            </div>
          </div>

          {/* Панель активной карточки */}
          <div className="flex flex-col gap-4">
            <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-lg shadow-black/20">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {currentCard.phase === 'teach' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/35">
                      <Lightbulb className="h-3.5 w-3.5" />
                      Новая идея
                    </span>
                  )}
                  {currentCard.phase === 'echo' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-semibold text-violet-300 ring-1 ring-violet-500/35">
                      <Brain className="h-3.5 w-3.5" />
                      Проверка из буфера памяти (Zero-Echo)
                    </span>
                  )}
                  {currentCard.phase === 'test' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/35">
                      Повторение
                    </span>
                  )}

                  <span className="font-mono text-xs text-slate-400">
                    Ход {currentColdCtx.moveNumber}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowBranchLabel((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
                >
                  {showBranchLabel ? (
                    <EyeOff className="h-3 w-3" />
                  ) : (
                    <Eye className="h-3 w-3" />
                  )}
                  {showBranchLabel ? 'Скрыть ветку' : 'Показывать ветку'}
                </button>
              </div>

              {(showBranchLabel || cardState.kind === 'solved') && (
                <div className="mb-3">
                  <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-xs font-medium text-slate-200">
                    {currentColdCtx.branchName}
                  </span>
                </div>
              )}

              {/* Оценка движком */}
              {cardState.kind === 'checking' && (
                <div className="mb-4 inline-flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-950/35 px-3.5 py-2 text-xs font-medium text-sky-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  Движок проверяет ваш ход ({cardState.playedSan})...
                </div>
              )}

              {/* Направленная эскалация на хорошей альтернативе */}
              {cardState.kind === 'good_alt' && (
                <div className="mb-4 rounded-lg border border-sky-500/40 bg-sky-950/35 px-4 py-3 text-sm text-sky-100">
                  <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    {cardState.attemptCount === 1
                      ? `Хороший ход (${cardState.playedSan}), без штрафа!`
                      : `Снова неплохой ход (${cardState.playedSan}), без штрафа`}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-sky-100/90">
                    {cardState.attemptCount === 1 ? (
                      <>
                        Но в нашем репертуаре другая идея:{' '}
                        <strong className="text-white">
                          «{currentNode.conceptTitle}»
                        </strong>
                        . Найдите ход под эту цель.
                      </>
                    ) : (
                      <>
                        Подсказка без штрафа: посмотрите на{' '}
                        <strong className="text-amber-300">
                          подсвеченную фигуру
                        </strong>{' '}
                        для идеи «{currentNode.conceptTitle}».
                      </>
                    )}
                  </p>
                  {cardState.note && (
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                      {cardState.note}
                    </p>
                  )}
                </div>
              )}

              {/* Опровержение при зевке или ошибке */}
              {cardState.kind === 'refutation' && (
                <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-950/40 p-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-rose-200">
                        Ошибка: <span className="font-mono">{cardState.playedSan}</span>{' '}
                        <span className="text-rose-400">→</span> Ответ:{' '}
                        <span className="font-mono">{cardState.refutationSan}</span>
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-rose-100/90">
                        {cardState.reason}
                      </p>
                      <button
                        type="button"
                        onClick={handleTryAgain}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-400"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Попробовать снова (откат 2 полуходов)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Показ идеи, контрастивной подсказки и заметки */}
              {currentCard.phase === 'teach' || cardState.kind === 'solved' ? (
                <div>
                  {cardState.kind === 'solved' &&
                    cardState.flexibleAccepted && (
                      <div className="mb-3 rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-100">
                        <strong className="text-emerald-300">Засчитано!</strong>{' '}
                        Ваш ход{' '}
                        <span className="font-mono font-semibold">
                          {cardState.flexibleAccepted.playedSan}
                        </span>{' '}
                        объективно не хуже теории (потеря ≤ 0.35). В основном
                        репертуаре мы обычно играем{' '}
                        <strong className="font-mono text-amber-300">
                          {cardState.flexibleAccepted.expectedSan}
                        </strong>{' '}
                        — {currentNode.conceptTitle}.
                      </div>
                    )}

                  <h2 className="text-base font-semibold tracking-tight text-slate-100">
                    {currentNode.conceptTitle}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                    {currentNode.explanation}
                  </p>

                  {currentNode.whyNotAlternative && (
                    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs leading-relaxed text-slate-300">
                      <span className="font-semibold text-amber-300">
                        Почему именно этот ход?{' '}
                      </span>
                      {currentNode.whyNotAlternative}
                    </div>
                  )}

                  <MnemonicNoteBox
                    key={currentNode.id}
                    nodeId={currentNode.id}
                    initialText={profile.notes[currentNode.id]?.text ?? ''}
                    onSave={onSaveNote}
                  />

                  {currentCard.phase === 'teach' && cardState.kind !== 'solved' && (
                    <div className="mt-3 flex items-center gap-2 text-xs text-amber-300">
                      <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono font-semibold">
                        Сыграйте на доске: {currentNode.moveNumber}.{' '}
                        {currentNode.expectedMove?.san}
                      </span>
                    </div>
                  )}

                  {cardState.kind === 'solved' && (
                    <div className="mt-4 flex flex-col gap-3 rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-3.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{cardState.badgeText}</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAdvanceNext}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-sm transition hover:bg-emerald-400 sm:w-auto sm:self-start"
                      >
                        Дальше (Enter / Пробел)
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                  <h2 className="text-sm font-semibold text-slate-100">
                    Найдите сильнейший ход белых
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {hintLevel === 0 &&
                      'Оцените структуру после последнего хода чёрных и сделайте точный ход на доске.'}
                    {hintLevel === 1 &&
                      'Подсказка 1/2: посмотрите на фигуру на жёлтой клетке.'}
                    {hintLevel === 2 &&
                      'Подсказка 2/2: сыграйте по зелёной стрелке на доске.'}
                  </p>

                  <div className="mt-3.5">
                    <button
                      type="button"
                      disabled={
                        cardState.kind !== 'awaiting-move' &&
                        cardState.kind !== 'good_alt'
                      }
                      onClick={handleHint}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-500/50 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
                      {hintLevel === 0
                        ? 'Подсказка (клетка)'
                        : hintLevel === 1
                          ? 'Подсказка (стрелка)'
                          : 'Подсказка показана'}
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
