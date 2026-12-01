import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Brain,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Eye,
  EyeOff,
  Flame,
  HelpCircle,
  Layers,
  Lightbulb,
  Loader2,
  Lock,
  Moon,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { Rating } from 'ts-fsrs';
import { ChessBoard } from './ChessBoard';
import { MemoryScheduleModal } from './MemoryScheduleModal';
import { MnemonicNoteBox } from './MnemonicNoteBox';
import {
  OPENINGS_REGISTRY,
  OPENING_FAMILIES,
  getAllBranchDecisionIds,
  getAllBranches,
  getAllColdStartMap,
  getAllDecisionIds,
  getBranchById,
  getColdStartEntry,
  getDeckForBranch,
  getDecksInFamily,
  getEnabledOpenings,
  getFamilyMasteryStats,
  getMiddlegamePlan,
  getNodeById,
  getOpeningById,
  getOpeningFamilyById,
  getOpeningMasteryStats,
  isSharedFenAcrossEnabledDecks,
} from '../data/openingsRegistry';
import {
  DEFAULT_START_FEN,
  safeCreateChess,
} from '../engine/chessUtils';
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
import {
  evaluatePlayerMove,
  getLegalDests,
} from '../engine/openingGraph';
import { buildPositionHistory } from '../engine/moveHistory';
import {
  selectNextPlanQuizIndex,
  shufflePlanQuiz,
  type ShuffledPlanQuiz,
} from '../engine/planQuizUtils';
import {
  computeStreakStats,
  getDateKey,
  getRemainingNewToday,
  loadTrainingFormat,
  loadTrainingStrictness,
  normalizeDailyNewLimit,
  saveTrainingFormat,
  saveTrainingStrictness,
} from '../engine/profileStore';
import {
  getMasteryStats,
  gradeNodeWithFsrs,
  markNodeAsTaught,
} from '../engine/progressStore';
import {
  clearActiveSessionSnapshot,
  createSnapshotFromSession,
  loadActiveSessionSnapshot,
  restoreSessionFromSnapshot,
  saveActiveSessionSnapshot,
  serializeScopeKey,
  type PersistedSessionSnapshot,
} from '../engine/sessionPersistence';
import {
  buildCramDryRunSession,
  buildEarlyCheckSession,
  buildSmartSessionQueue,
  buildWeakSpotSession,
  createSessionState,
  getScheduleSummary,
  getSessionSummary,
  resolveScopeNodeIds,
  submitSessionCardOutcome,
  type SessionState,
} from '../engine/sessionQueue';
import type {
  DefenseGroup,
  OpeningFamilyId,
  ProgressMap,
  TrainingFormat,
  TrainingScope,
  TrainingStrictness,
  UserProfile,
} from '../types/opening';

export interface SmartTrainingViewProps {
  accountKey: string;
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onSaveNote: (nodeId: string, text: string) => void;
  onRecordActivity: (delta: {
    reviews?: number;
    correct?: number;
    newLearned?: number;
  }) => void;
  onRecordPlanQuiz: (
    branchId: string,
    correct: boolean,
    questionIndex?: number
  ) => void;
  onSetDailyNewLimit: (limit: number) => void;
  onUnlockExtraNew: (amount: number) => void;
  onSwitchToSparring: () => void;
  onSwitchToBlitz: () => void;
  trainingScope: TrainingScope;
  onChangeTrainingScope: (scope: TrainingScope) => void;
  onToggleEnabledOpening?: (openingId: string) => void;
  onToggleEnabledFamily?: (familyId: OpeningFamilyId) => void;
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
  const chess = safeCreateChess(fen);
  if (!chess.inCheck()) return false;
  return chess.turn() === 'w' ? 'white' : 'black';
}

function formatShortCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function LiveStopwatch({
  active,
  timerStartRef,
  pauseStartedAtRef,
  frozenMs,
}: {
  active: boolean;
  timerStartRef: { current: number };
  pauseStartedAtRef: { current: number | null };
  frozenMs: number;
}) {
  const [ms, setMs] = useState<number>(frozenMs);

  useEffect(() => {
    if (!active) return;
    const tick = () => {
      if (timerStartRef.current > 0 && pauseStartedAtRef.current === null) {
        setMs(Date.now() - timerStartRef.current);
      }
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [active, timerStartRef, pauseStartedAtRef]);

  return <>{formatLatencySeconds(active ? ms : frozenMs)}</>;
}

function formatLongCountdown(msRemaining: number): string {
  const totalMin = Math.max(1, Math.round(msRemaining / 60000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins}м`;
  return `${hours}ч ${mins}м`;
}

const DAILY_NEW_PRESETS = [4, 6, 10];

function formatMoveSequence(moves: string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const moveNum = Math.floor(i / 2) + 1;
    const white = moves[i];
    const black = moves[i + 1];
    parts.push(black ? `${moveNum}.${white} ${black}` : `${moveNum}.${white}`);
  }
  return parts.join(' ');
}

function buildShuffledPlanQuizForBranch(
  branchId: string,
  lastQuestionIndex?: number
): { branchId: string; questionIndex: number; quiz: ShuffledPlanQuiz } | null {
  const plan = getMiddlegamePlan(branchId);
  if (!plan) return null;
  const quizzes = plan.planQuizzes?.length ? plan.planQuizzes : [plan.planQuiz];
  const questionIndex = selectNextPlanQuizIndex(
    quizzes.length,
    lastQuestionIndex
  );
  return {
    branchId,
    questionIndex,
    quiz: shufflePlanQuiz(quizzes[questionIndex]),
  };
}

const DEFENSE_GROUP_OPTIONS: Array<{ group: DefenseGroup; label: string }> = [
  { group: 'e6', label: 'Отказанный (2... e6 · 4 ветки)' },
  { group: 'c6', label: 'Славянская (2... c6 · 3 ветки)' },
  { group: 'dxc4', label: 'Принятый (2... dxc4 · 2 ветки)' },
  { group: 'other', label: 'Редкие и гамбиты (5 веток)' },
];

const FORMAT_OPTIONS: Array<{ value: TrainingFormat; label: string }> = [
  { value: 'mixed', label: 'Умный микс' },
  { value: 'single', label: '1 ход' },
  { value: 'chunks_3', label: '3 хода' },
  { value: 'chunks_4', label: '4 хода' },
  { value: 'chunks_5', label: '5 ходов' },
];

function getScopeLabel(scope: TrainingScope): string {
  if (scope.kind === 'all') {
    return OPENINGS_REGISTRY.length > 1
      ? 'Все активные дебюты (микс)'
      : 'Весь репертуар (микс)';
  }
  if (scope.kind === 'family') {
    return getOpeningFamilyById(scope.familyId)?.title ?? scope.familyId;
  }
  if (scope.kind === 'opening') {
    return getOpeningById(scope.openingId)?.title ?? scope.openingId;
  }
  if (scope.kind === 'group') {
    for (const deck of OPENINGS_REGISTRY) {
      const grp = deck.defenseGroups.find((g) => g.id === scope.group);
      if (grp) return grp.label;
    }
    return (
      DEFENSE_GROUP_OPTIONS.find((g) => g.group === scope.group)?.label ??
      scope.group
    );
  }
  return getBranchById(scope.branchId)?.shortName ?? 'Выбранная ветка';
}

function getBranchTerminalFen(branchId: string): string {
  const branch = getBranchById(branchId);
  const chess = new Chess();
  if (branch) {
    for (const san of branch.canonicalMoves) {
      chess.move(san);
    }
  }
  return chess.fen();
}

export function SmartTrainingView({
  accountKey,
  progress,
  onProgressChange,
  profile,
  onSaveNote,
  onRecordActivity,
  onRecordPlanQuiz,
  onSetDailyNewLimit,
  onUnlockExtraNew,
  onSwitchToSparring,
  onSwitchToBlitz,
  trainingScope,
  onChangeTrainingScope,
  onToggleEnabledOpening,
  onToggleEnabledFamily,
  muted,
  targetedWeakIds,
  onClearTargetedWeak,
}: SmartTrainingViewProps) {
  const [strictness, setStrictness] = useState<TrainingStrictness>(() =>
    loadTrainingStrictness()
  );
  const [trainingFormat, setTrainingFormat] = useState<TrainingFormat>(() =>
    loadTrainingFormat()
  );
  const [interleave8020, setInterleave8020] = useState<boolean>(true);
  const [scopeMenuOpen, setScopeMenuOpen] = useState<boolean>(false);

  const activeAllDecisionIds = useMemo(
    () => getAllDecisionIds(profile.enabledOpeningIds),
    [profile.enabledOpeningIds]
  );
  const activeBranches = useMemo(
    () => getAllBranches(profile.enabledOpeningIds),
    [profile.enabledOpeningIds]
  );
  const activeBranchDecisionIds = useMemo(
    () => getAllBranchDecisionIds(profile.enabledOpeningIds),
    [profile.enabledOpeningIds]
  );
  const activeColdStartMap = useMemo(
    () => getAllColdStartMap(profile.enabledOpeningIds),
    [profile.enabledOpeningIds]
  );

  const scopeInfo = useMemo(
    () =>
      resolveScopeNodeIds({
        scope: trainingScope,
        allNodeIds: activeAllDecisionIds,
        branches: activeBranches,
        branchDecisionIds: activeBranchDecisionIds,
      }),
    [
      trainingScope,
      activeAllDecisionIds,
      activeBranches,
      activeBranchDecisionIds,
    ]
  );

  const [initialBoot] = useState<{
    session: SessionState;
    taughtNodeIds: string[];
    activeChunkStep: number;
    sessionMode: 'scientific' | 'cram_dry_run';
  }>(() => {
    const hasTargeted = Boolean(targetedWeakIds && targetedWeakIds.length > 0);
    const snapshot: PersistedSessionSnapshot | null = hasTargeted
      ? null
      : loadActiveSessionSnapshot({
          accountKey,
          dateKey: getDateKey(),
          scopeKey: serializeScopeKey(trainingScope),
          formatMode: loadTrainingFormat(),
        });

    if (snapshot) {
      return restoreSessionFromSnapshot(snapshot);
    }

    const initialScope = resolveScopeNodeIds({
      scope: trainingScope,
      allNodeIds: activeAllDecisionIds,
      branches: activeBranches,
      branchDecisionIds: activeBranchDecisionIds,
    });
    const cards = hasTargeted
      ? buildWeakSpotSession({
          weakNodeIds: targetedWeakIds!,
          allNodeIds: activeAllDecisionIds,
          progress,
          coldStartMap: activeColdStartMap,
        })
      : buildSmartSessionQueue({
          allNodeIds: activeAllDecisionIds,
          progress,
          coldStartMap: activeColdStartMap,
          remainingNewToday: getRemainingNewToday(profile),
          scopeNodeIds:
            trainingScope.kind === 'all'
              ? undefined
              : initialScope.focusedNodeIds,
          otherNodeIds: initialScope.otherNodeIds,
          interleaveFocused: true,
          trainingFormat: loadTrainingFormat(),
          branchDecisionIds: activeBranchDecisionIds,
          scopeBranchIds: initialScope.scopeBranchIds,
          planQuizHistory: profile.planQuizHistory,
        });

    return {
      session: createSessionState(cards),
      taughtNodeIds: [],
      activeChunkStep: 0,
      sessionMode: 'scientific',
    };
  });

  const [sessionMode, setSessionMode] = useState<'scientific' | 'cram_dry_run'>(
    initialBoot.sessionMode
  );
  const [session, setSession] = useState<SessionState>(initialBoot.session);
  const [taughtNodeIds, setTaughtNodeIds] = useState<string[]>(
    initialBoot.taughtNodeIds
  );

  const firstActiveNodeId =
    Boolean(session.currentCard?.exerciseType?.startsWith('chunk')) &&
    session.currentCard?.chunkNodeIds
      ? session.currentCard.chunkNodeIds[initialBoot.activeChunkStep]
      : session.currentCard?.exerciseType === 'plan_check'
        ? undefined
        : session.currentCard?.nodeId;
  const initialCtx = firstActiveNodeId
    ? getColdStartEntry(firstActiveNodeId)
    : undefined;
  const [showBranchLabel, setShowBranchLabel] = useState<boolean>(false);
  const [boardFen, setBoardFen] = useState<string>(() => {
    if (initialBoot.session.currentCard?.exerciseType === 'plan_check') {
      return getBranchTerminalFen(initialBoot.session.currentCard.branchId);
    }
    return initialCtx?.preBlackFen ?? DEFAULT_START_FEN;
  });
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
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [chunkStepIndex, setChunkStepIndex] = useState<number>(
    initialBoot.activeChunkStep
  );
  const [chunkResults, setChunkResults] = useState<
    Array<{ san: string; conceptTitle: string; clean: boolean }>
  >([]);
  const [planCheckSelectedIdx, setPlanCheckSelectedIdx] = useState<
    number | null
  >(null);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState<boolean>(false);
  const [desktopSettingsOpen, setDesktopSettingsOpen] = useState<boolean>(false);
  const [mobileWhyOpen, setMobileWhyOpen] = useState<boolean>(false);
  const [expandedFamilies, setExpandedFamilies] = useState<
    Record<string, boolean>
  >({});
  const [expandedSystems, setExpandedSystems] = useState<
    Record<string, boolean>
  >({});
  const [scheduleModalOpen, setScheduleModalOpen] = useState<boolean>(false);
  const [isReplayingPath, setIsReplayingPath] = useState<boolean>(false);
  const [activePlanQuizState, setActivePlanQuizState] = useState<{
    branchId: string;
    questionIndex: number;
    quiz: ShuffledPlanQuiz;
  } | null>(() =>
    initialBoot.session.currentCard?.exerciseType === 'plan_check'
      ? buildShuffledPlanQuizForBranch(
          initialBoot.session.currentCard.branchId,
          profile.planQuizHistory?.[initialBoot.session.currentCard.branchId]
            ?.lastQuestionIndex
        )
      : null
  );

  const timerStartRef = useRef<number>(0);
  const pauseStartedAtRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const mutedRef = useRef<boolean>(muted);
  const checkTokenRef = useRef<number>(0);
  const scopeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    if (!scopeMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (
        scopeMenuRef.current &&
        !scopeMenuRef.current.contains(e.target as Node)
      ) {
        setScopeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [scopeMenuOpen]);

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
    (card: SessionState['currentCard']) => {
      clearTimers();
      checkTokenRef.current += 1;
      pauseStartedAtRef.current = null;
      setChunkStepIndex(0);
      setChunkResults([]);
      setPlanCheckSelectedIdx(null);
      setHintLevel(0);
      setGoodAltAttempts(0);
      setHadMistakeInCard(false);
      setUsedHintInCard(false);
      setElapsedMs(0);
      setRefutationArrow(null);
      setMobileWhyOpen(false);
      setIsReplayingPath(false);

      if (!card) {
        setActivePlanQuizState(null);
        return;
      }
      if (card.exerciseType === 'plan_check') {
        setActivePlanQuizState(
          buildShuffledPlanQuizForBranch(
            card.branchId,
            profile.planQuizHistory?.[card.branchId]?.lastQuestionIndex
          )
        );
        setBoardFen(getBranchTerminalFen(card.branchId));
        setLastMove(undefined);
        setCardState({ kind: 'awaiting-move' });
        return;
      }
      setActivePlanQuizState(null);

      const nodeId =
        Boolean(card.exerciseType?.startsWith('chunk')) && card.chunkNodeIds
          ? card.chunkNodeIds[0]
          : card.nodeId;
      const ctx = getColdStartEntry(nodeId);
      if (!ctx) return;

      setBoardFen(ctx.preBlackFen);
      setLastMove([
        ctx.preBlackLastMove[0] as cg.Key,
        ctx.preBlackLastMove[1] as cg.Key,
      ]);
      setCardState({ kind: 'animating-entry' });
    },
    [clearTimers, profile.planQuizHistory]
  );

  const currentCard = session.currentCard;
  const isPlanCheckCard = currentCard?.exerciseType === 'plan_check';
  const isChunkCard =
    Boolean(currentCard?.exerciseType?.startsWith('chunk')) &&
    Boolean(currentCard?.chunkNodeIds && currentCard.chunkNodeIds.length > 0);
  const activeNodeId = isPlanCheckCard
    ? undefined
    : isChunkCard
      ? currentCard!.chunkNodeIds![chunkStepIndex]
      : currentCard?.nodeId;
  const currentNode = activeNodeId ? getNodeById(activeNodeId) : undefined;
  const currentColdCtx = activeNodeId
    ? getColdStartEntry(activeNodeId)
    : undefined;
  const activePlan = isPlanCheckCard && currentCard
    ? getMiddlegamePlan(currentCard.branchId)
    : undefined;
  const activePlanBranch = isPlanCheckCard && currentCard
    ? getBranchById(currentCard.branchId)
    : undefined;
  const activeDeckForCard = currentCard
    ? getDeckForBranch(currentCard.branchId)
    : undefined;
  const activePlayerColor =
    currentNode?.playerColor ?? activePlanBranch?.playerColor ?? 'white';
  const hasMultipleColors = useMemo(
    () =>
      new Set(
        getEnabledOpenings(profile.enabledOpeningIds).map((d) => d.playerColor)
      ).size > 1,
    [profile.enabledOpeningIds]
  );
  const isSharedFen = useMemo(
    () =>
      isSharedFenAcrossEnabledDecks(
        boardFen || currentColdCtx?.targetFen || '',
        profile.enabledOpeningIds
      ),
    [boardFen, currentColdCtx?.targetFen, profile.enabledOpeningIds]
  );

  // Live 1s clock while on Lock Screen so countdowns tick smoothly
  useEffect(() => {
    if (currentCard) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [currentCard]);

  // Persist active training session across tab switches & PWA restarts
  useEffect(() => {
    if (targetedWeakIds && targetedWeakIds.length > 0) return;
    if (!session.currentCard) {
      clearActiveSessionSnapshot();
      return;
    }
    const snapshot = createSnapshotFromSession({
      key: {
        accountKey,
        dateKey: getDateKey(),
        scopeKey: serializeScopeKey(trainingScope),
        formatMode: trainingFormat,
        sessionMode,
      },
      session,
      taughtNodeIds,
      activeChunkStep: chunkStepIndex,
    });
    saveActiveSessionSnapshot(snapshot);
  }, [
    targetedWeakIds,
    accountKey,
    trainingScope,
    trainingFormat,
    sessionMode,
    session,
    taughtNodeIds,
    chunkStepIndex,
  ]);

  const activeCardKey = currentCard
    ? `${currentCard.nodeId}:${currentCard.phase}:${currentCard.exerciseType ?? 'single'}:${session.completedCards}:${session.totalAttempts}:${sessionMode}`
    : 'done';

  useEffect(() => {
    if (!currentCard || currentCard.exerciseType === 'plan_check') return;
    const targetId =
      Boolean(currentCard.exerciseType?.startsWith('chunk')) &&
      currentCard.chunkNodeIds
        ? currentCard.chunkNodeIds[chunkStepIndex]
        : currentCard.nodeId;
    const ctx = getColdStartEntry(targetId);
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

  const handleToggleStrictness = (next: TrainingStrictness) => {
    setStrictness(next);
    saveTrainingStrictness(next);
  };

  const handleAdvanceNext = useCallback(() => {
    if (cardState.kind !== 'solved' || !currentCard) return;
    const finalLatency =
      timerStartRef.current > 0
        ? Math.max(0, Date.now() - timerStartRef.current)
        : elapsedMs;
    const isTeachStep = cardState.isTeachStep;
    const passedCleanly = isPlanCheckCard
      ? true
      : isChunkCard
        ? chunkResults.every((r) => r.clean)
        : !hadMistakeInCard && !usedHintInCard;

    const nextSession = submitSessionCardOutcome(session, {
      passedCleanly,
      isTeachStep,
      latencyMs: finalLatency,
    });
    setSession(nextSession);
    preparePreBlackState(nextSession.currentCard);
  }, [
    cardState,
    currentCard,
    elapsedMs,
    isPlanCheckCard,
    isChunkCard,
    chunkResults,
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

  const startScientificSession = useCallback(
    (opts?: {
      overrideRemainingNew?: number;
      scope?: TrainingScope;
      interleave?: boolean;
      format?: TrainingFormat;
    }) => {
      clearTimers();
      clearActiveSessionSnapshot();
      onClearTargetedWeak?.();
      setSessionMode('scientific');
      setTaughtNodeIds([]);
      const nextScope = opts?.scope ?? trainingScope;
      const nextInterleave = opts?.interleave ?? interleave8020;
      const nextFormat = opts?.format ?? trainingFormat;
      const resolved = resolveScopeNodeIds({
        scope: nextScope,
        allNodeIds: activeAllDecisionIds,
        branches: activeBranches,
        branchDecisionIds: activeBranchDecisionIds,
      });

      const cards = buildSmartSessionQueue({
        allNodeIds: activeAllDecisionIds,
        progress,
        coldStartMap: activeColdStartMap,
        remainingNewToday:
          opts?.overrideRemainingNew ?? getRemainingNewToday(profile),
        scopeNodeIds:
          nextScope.kind === 'all' ? undefined : resolved.focusedNodeIds,
        otherNodeIds: resolved.otherNodeIds,
        interleaveFocused: nextInterleave,
        trainingFormat: nextFormat,
        branchDecisionIds: activeBranchDecisionIds,
        scopeBranchIds: resolved.scopeBranchIds,
        planQuizHistory: profile.planQuizHistory,
      });
      const nextSession = createSessionState(cards);
      setSession(nextSession);
      preparePreBlackState(nextSession.currentCard);
    },
    [
      clearTimers,
      onClearTargetedWeak,
      trainingScope,
      interleave8020,
      trainingFormat,
      progress,
      profile,
      preparePreBlackState,
      activeAllDecisionIds,
      activeBranches,
      activeBranchDecisionIds,
      activeColdStartMap,
    ]
  );

  const startDryRunSession = useCallback(
    (allowUnseenInFocused = false) => {
      clearTimers();
      clearActiveSessionSnapshot();
      onClearTargetedWeak?.();
      setSessionMode('cram_dry_run');
      setTaughtNodeIds([]);
      const cards = buildCramDryRunSession({
        allNodeIds: activeAllDecisionIds,
        progress,
        coldStartMap: activeColdStartMap,
        scopeNodeIds:
          trainingScope.kind === 'all' ? undefined : scopeInfo.focusedNodeIds,
        otherNodeIds: scopeInfo.otherNodeIds,
        interleaveFocused: interleave8020,
        trainingFormat,
        branchDecisionIds: activeBranchDecisionIds,
        scopeBranchIds: scopeInfo.scopeBranchIds,
        allowUnseenInFocused,
      });
      const nextSession = createSessionState(cards);
      setSession(nextSession);
      preparePreBlackState(nextSession.currentCard);
    },
    [
      clearTimers,
      onClearTargetedWeak,
      progress,
      trainingScope.kind,
      scopeInfo,
      interleave8020,
      trainingFormat,
      preparePreBlackState,
      activeAllDecisionIds,
      activeBranchDecisionIds,
      activeColdStartMap,
    ]
  );

  const startEarlyCheck = useCallback(() => {
    clearTimers();
    setSessionMode('scientific');
    const cards = buildEarlyCheckSession({
      allNodeIds:
        trainingScope.kind === 'all'
          ? activeAllDecisionIds
          : scopeInfo.focusedNodeIds,
      progress,
      coldStartMap: activeColdStartMap,
    });
    const nextSession = createSessionState(cards);
    setSession(nextSession);
    preparePreBlackState(nextSession.currentCard);
  }, [
    clearTimers,
    trainingScope.kind,
    scopeInfo,
    progress,
    preparePreBlackState,
    activeAllDecisionIds,
    activeColdStartMap,
  ]);

  const handleSelectScope = (nextScope: TrainingScope) => {
    setScopeMenuOpen(false);
    onChangeTrainingScope(nextScope);
    startScientificSession({ scope: nextScope });
  };

  const handleToggleInterleave = (nextVal: boolean) => {
    setInterleave8020(nextVal);
    startScientificSession({ interleave: nextVal });
  };

  const handleSelectFormat = (nextFormat: TrainingFormat) => {
    setTrainingFormat(nextFormat);
    saveTrainingFormat(nextFormat);
    startScientificSession({ format: nextFormat });
  };

  const handleUnlockExtraFour = useCallback(() => {
    onUnlockExtraNew(4);
    const updatedRemaining = getRemainingNewToday(profile) + 4;
    startScientificSession({ overrideRemainingNew: updatedRemaining });
  }, [onUnlockExtraNew, profile, startScientificSession]);

  const completePlyAndMaybeAdvanceChunk = useCallback(
    (
      playedOrExpectedSan: string,
      afterMoveFen: string,
      orig: cg.Key,
      dest: cg.Key,
      flexibleExpectedSan?: string
    ) => {
      if (!currentCard || !currentNode || !activeNodeId) return;
      const latencyMs =
        timerStartRef.current > 0
          ? Math.max(0, Date.now() - timerStartRef.current)
          : elapsedMs;
      setElapsedMs(latencyMs);
      setBoardFen(afterMoveFen);
      setLastMove([orig, dest]);
      playMoveSound('success', mutedRef.current);

      const isTeachStep = !isChunkCard && currentCard.phase === 'teach';
      const clean = !hadMistakeInCard && !usedHintInCard;
      let resolvedBadgeText = `Разминка (${formatLatencySeconds(latencyMs)}) · Расписание FSRS не изменено`;

      if (sessionMode !== 'cram_dry_run') {
        if (isTeachStep) {
          const alreadyTaught =
            taughtNodeIds.includes(activeNodeId) ||
            (progress[activeNodeId]?.attempts ?? 0) > 0;
          if (!alreadyTaught) {
            const nextProgress = markNodeAsTaught(progress, activeNodeId);
            onProgressChange(nextProgress);
            setTaughtNodeIds((prev) =>
              prev.includes(activeNodeId) ? prev : [...prev, activeNodeId]
            );
            onRecordActivity({ reviews: 1, correct: 1, newLearned: 1 });
          } else {
            onRecordActivity({ reviews: 1, correct: 1 });
          }
          resolvedBadgeText =
            'Запомнили идею — проверим без подсказок через несколько позиций (Zero-Echo)';
        } else {
          const wasNew =
            !taughtNodeIds.includes(activeNodeId) &&
            (progress[activeNodeId]?.attempts ?? 0) === 0;
          const rating = flexibleExpectedSan
            ? Rating.Good
            : computeAutoRating({
                hadMistake: hadMistakeInCard,
                usedHint: usedHintInCard,
                latencyMs,
              });

          const graded = gradeNodeWithFsrs(
            progress,
            activeNodeId,
            rating,
            latencyMs
          );
          onProgressChange(graded.nextProgress);
          onRecordActivity({
            reviews: 1,
            correct: clean || Boolean(flexibleExpectedSan) ? 1 : 0,
            newLearned: wasNew ? 1 : 0,
          });
          resolvedBadgeText = formatRatingBadgeRussian(
            rating,
            latencyMs,
            graded.dueIso
          );
        }
      }

      const nextChunkResults = isChunkCard
        ? [
            ...chunkResults,
            {
              san: `${currentNode.moveNumber}. ${currentNode.expectedMove?.san ?? playedOrExpectedSan}`,
              conceptTitle: currentNode.conceptTitle ?? '',
              clean,
            },
          ]
        : chunkResults;

      if (
        isChunkCard &&
        currentCard.chunkNodeIds &&
        chunkStepIndex < currentCard.chunkNodeIds.length - 1
      ) {
        const nextIdx = chunkStepIndex + 1;
        const nextNodeId = currentCard.chunkNodeIds[nextIdx];
        const nextCtx = getColdStartEntry(nextNodeId);
        setChunkResults(nextChunkResults);
        pauseTimer();
        setCardState({ kind: 'animating-entry' });

        schedule(() => {
          if (!nextCtx) return;
          setChunkStepIndex(nextIdx);
          setBoardFen(nextCtx.targetFen);
          setLastMove([
            nextCtx.blackMoveFrom as cg.Key,
            nextCtx.blackMoveTo as cg.Key,
          ]);
          setHintLevel(0);
          setGoodAltAttempts(0);
          setHadMistakeInCard(false);
          setUsedHintInCard(false);
          setElapsedMs(0);
          setRefutationArrow(null);
          setCardState({ kind: 'awaiting-move' });
          timerStartRef.current = Date.now();
          pauseStartedAtRef.current = null;
          playMoveSound('move', mutedRef.current);
        }, 320);
        return;
      }

      if (isChunkCard) {
        setChunkResults(nextChunkResults);
        const allClean = nextChunkResults.every((r) => r.clean);
        resolvedBadgeText = allClean
          ? 'Связка пройдена чисто!'
          : 'Связка завершена — вернём на закрепление позже';
      }

      setCardState({
        kind: 'solved',
        isTeachStep,
        badgeText: resolvedBadgeText,
        ...(flexibleExpectedSan
          ? {
              flexibleAccepted: {
                playedSan: playedOrExpectedSan,
                expectedSan: flexibleExpectedSan,
              },
            }
          : {}),
      });
    },
    [
      currentCard,
      currentNode,
      activeNodeId,
      elapsedMs,
      isChunkCard,
      hadMistakeInCard,
      usedHintInCard,
      sessionMode,
      chunkResults,
      chunkStepIndex,
      onRecordActivity,
      progress,
      taughtNodeIds,
      onProgressChange,
      pauseTimer,
      schedule,
    ]
  );

  const acceptFlexibleAlternative = useCallback(
    (playedSan: string, afterMoveFen: string, orig: cg.Key, dest: cg.Key) => {
      if (!currentNode) return;
      completePlyAndMaybeAdvanceChunk(
        playedSan,
        afterMoveFen,
        orig,
        dest,
        currentNode.expectedMove?.san ?? ''
      );
    },
    [currentNode, completePlyAndMaybeAdvanceChunk]
  );

  const handleGoodAlternativeStrict = useCallback(
    (
      playedSan: string,
      afterMoveFen: string,
      orig: cg.Key,
      dest: cg.Key,
      note?: string
    ) => {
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
      if (!currentCard || !currentNode || !currentColdCtx || isPlanCheckCard) return;
      if (
        cardState.kind !== 'awaiting-move' &&
        cardState.kind !== 'good_alt'
      ) {
        return;
      }

      const evaluation = evaluatePlayerMove(currentNode, boardFen, orig, dest);
      if (evaluation.kind === 'illegal') return;

      // Step A: Matches expectedMove
      if (evaluation.kind === 'expected') {
        completePlyAndMaybeAdvanceChunk(
          evaluation.san,
          evaluation.nextFen,
          evaluation.lastMove[0] as cg.Key,
          evaluation.lastMove[1] as cg.Key
        );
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
      isPlanCheckCard,
      cardState.kind,
      boardFen,
      strictness,
      schedule,
      pauseTimer,
      resumeTimer,
      completePlyAndMaybeAdvanceChunk,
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
    () => getMasteryStats(progress, activeAllDecisionIds),
    [progress, activeAllDecisionIds]
  );

  const scheduleSummary = useMemo(
    () =>
      getScheduleSummary(
        progress,
        trainingScope.kind === 'all'
          ? activeAllDecisionIds
          : scopeInfo.focusedNodeIds,
        profile,
        new Date(nowMs)
      ),
    [
      progress,
      trainingScope.kind,
      activeAllDecisionIds,
      scopeInfo.focusedNodeIds,
      profile,
      nowMs,
    ]
  );

  const streakStats = useMemo(() => computeStreakStats(profile), [profile]);

  const dests = useMemo(() => {
    if (
      isPlanCheckCard ||
      !boardFen ||
      !currentCard ||
      (cardState.kind !== 'awaiting-move' && cardState.kind !== 'good_alt')
    ) {
      return new Map<cg.Key, cg.Key[]>();
    }
    const chess = safeCreateChess(boardFen);
    const expectedTurn = activePlayerColor === 'white' ? 'w' : 'b';
    if (chess.turn() !== expectedTurn) return new Map<cg.Key, cg.Key[]>();
    return getLegalDests(boardFen);
  }, [isPlanCheckCard, boardFen, currentCard, cardState.kind, activePlayerColor]);

  const turnColor: cg.Color = useMemo(() => {
    if (!boardFen) return 'white';
    return safeCreateChess(boardFen).turn() === 'w' ? 'white' : 'black';
  }, [boardFen]);

  const checkColor = useMemo(
    () => (boardFen ? getCheckColor(boardFen) : false),
    [boardFen]
  );

  const autoShapes = useMemo<DrawShape[]>(() => {
    if (!currentCard) return [];
    if (isPlanCheckCard) {
      if (planCheckSelectedIdx === null || !activePlan) return [];
      const shapes: DrawShape[] = [];
      for (const arrow of activePlan.planArrows) {
        shapes.push({
          orig: arrow.orig as cg.Key,
          dest: arrow.dest as cg.Key,
          brush: arrow.brush,
        });
      }
      for (const hl of activePlan.planHighlights) {
        shapes.push({ orig: hl.square as cg.Key, brush: hl.brush });
      }
      return shapes;
    }

    if (!currentNode) return [];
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
    currentCard,
    isPlanCheckCard,
    planCheckSelectedIdx,
    activePlan,
    currentNode,
    cardState.kind,
    refutationArrow,
    hintLevel,
    goodAltAttempts,
  ]);

  const sessionSummary = useMemo(() => getSessionSummary(session), [session]);
  const weakestBranchName = useMemo(() => {
    if (!sessionSummary.weakestBranchId) return null;
    return (
      getBranchById(sessionSummary.weakestBranchId)?.shortName ?? null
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

  const nextDueMs = scheduleSummary.nextDueAt
    ? new Date(scheduleSummary.nextDueAt).getTime()
    : null;
  const msUntilNext = nextDueMs !== null ? Math.max(0, nextDueMs - nowMs) : null;
  const isShortIntradayWait =
    msUntilNext !== null && msUntilNext <= 60 * 60 * 1000;
  const maxForecastCount = Math.max(
    1,
    ...scheduleSummary.forecast7Days.map((d) => d.count)
  );
  const activeNewLimit = normalizeDailyNewLimit(profile.dailyNewLimit);
  const dailyNewTotalAllowed =
    activeNewLimit + (profile.extraNewByDate?.[getDateKey()] ?? 0);
  const activeScopeNodes =
    trainingScope.kind === 'all'
      ? activeAllDecisionIds
      : scopeInfo.focusedNodeIds;

  const activeBranch = currentCard
    ? getBranchById(currentCard.branchId)
    : undefined;

  const targetPly = useMemo(() => {
    if (!currentCard) return 0;
    if (isPlanCheckCard) {
      return activePlanBranch ? activePlanBranch.canonicalMoves.length : 0;
    }
    if (cardState.kind === 'solved') {
      return Math.min(
        (currentColdCtx?.plyIndex ?? 0) + 1,
        activeBranch?.canonicalMoves.length ?? 0
      );
    }
    return currentColdCtx?.plyIndex ?? 0;
  }, [
    currentCard,
    isPlanCheckCard,
    activePlanBranch,
    cardState.kind,
    currentColdCtx?.plyIndex,
    activeBranch?.canonicalMoves.length,
  ]);

  const historyFrames = useMemo(
    () => buildPositionHistory(activeBranch?.canonicalMoves ?? [], targetPly),
    [activeBranch?.canonicalMoves, targetPly]
  );

  const [inspectState, setInspectState] = useState<{
    cardKey: string;
    step: number;
    ply: number;
  } | null>(null);

  const inspectPly =
    inspectState &&
    inspectState.cardKey === activeCardKey &&
    inspectState.step === chunkStepIndex
      ? inspectState.ply
      : null;

  const isInspectingHistory = inspectPly !== null && inspectPly < targetPly;

  const handleStepHistory = useCallback(
    (newPly: number | null) => {
      if (newPly === null || newPly >= targetPly) {
        setInspectState(null);
        resumeTimer();
      } else {
        const clamped = Math.max(0, Math.min(targetPly - 1, newPly));
        if (inspectPly === null) {
          pauseTimer();
        }
        setInspectState({
          cardKey: activeCardKey,
          step: chunkStepIndex,
          ply: clamped,
        });
      }
    },
    [
      targetPly,
      inspectPly,
      activeCardKey,
      chunkStepIndex,
      pauseTimer,
      resumeTimer,
    ]
  );

  useEffect(() => {
    if (!currentCard) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = inspectPly ?? targetPly;
        if (cur > 0) {
          handleStepHistory(cur - 1);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const cur = inspectPly ?? targetPly;
        if (cur < targetPly) {
          const next = cur + 1;
          handleStepHistory(next >= targetPly ? null : next);
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        handleStepHistory(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        handleStepHistory(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentCard, inspectPly, targetPly, handleStepHistory]);

  const displayFen = isInspectingHistory
    ? historyFrames[inspectPly]?.fen ??
      (boardFen || currentColdCtx?.targetFen || '')
    : boardFen || currentColdCtx?.targetFen || '';

  const displayLastMove = isInspectingHistory
    ? historyFrames[inspectPly]?.lastMove
    : lastMove;

  const displayDests = isInspectingHistory ? new Map() : dests;
  const displayMovable = isInspectingHistory
    ? undefined
    : dests.size > 0
      ? activePlayerColor
      : undefined;
  const displayShapes = isInspectingHistory ? [] : autoShapes;

  const teachBranch =
    currentCard && !isChunkCard && !isPlanCheckCard
      ? getBranchById(currentCard.branchId)
      : undefined;
  const teachContextMoves = useMemo(
    () =>
      teachBranch && currentCard?.phase === 'teach' && currentColdCtx
        ? teachBranch.canonicalMoves.slice(0, currentColdCtx.plyIndex)
        : [],
    [teachBranch, currentCard?.phase, currentColdCtx]
  );
  const teachMovePathText =
    teachContextMoves.length > 0 ? formatMoveSequence(teachContextMoves) : '';

  const cardReasonBadge = useMemo(() => {
    if (!currentCard || isPlanCheckCard) return null;
    if (isChunkCard && currentCard.chunkNodeIds) {
      return `Связка ${currentCard.chunkNodeIds.length} ходов`;
    }
    if (currentCard.phase === 'teach') {
      return `Новая ветка · Ступень ${currentColdCtx?.tier ?? 1}/3`;
    }
    if (currentCard.phase === 'echo') return 'Проверка Zero-Echo';
    const rec = activeNodeId ? progress[activeNodeId] : undefined;
    if (rec && rec.lapses >= 2) {
      return `Частая ошибка (${rec.lapses} промахов)`;
    }
    if (sessionMode === 'cram_dry_run') return 'Внеплановая разминка';
    if (rec?.lastReviewedAt) {
      const elapsedDays = Math.floor(
        (nowMs - Date.parse(rec.lastReviewedAt)) / 86400000
      );
      if (elapsedDays >= 1) {
        return `Плановый повтор · пауза ${elapsedDays} дн.`;
      }
    }
    return 'Плановый повтор';
  }, [
    currentCard,
    isPlanCheckCard,
    isChunkCard,
    currentColdCtx?.tier,
    activeNodeId,
    progress,
    sessionMode,
    nowMs,
  ]);

  const handleReplayFromStart = useCallback(() => {
    if (
      !currentColdCtx ||
      historyFrames.length === 0 ||
      cardState.kind === 'solved'
    ) {
      return;
    }
    clearTimers();
    pauseTimer();
    setIsReplayingPath(true);
    setInspectState(null);

    historyFrames.forEach((frame, idx) => {
      schedule(() => {
        setBoardFen(frame.fen);
        setLastMove(frame.lastMove);
        if (frame.san) {
          playMoveSound('move', mutedRef.current);
        }

        if (idx === historyFrames.length - 1) {
          setIsReplayingPath(false);
          setBoardFen(currentColdCtx.targetFen);
          setLastMove([
            currentColdCtx.blackMoveFrom as cg.Key,
            currentColdCtx.blackMoveTo as cg.Key,
          ]);
          resumeTimer();
        }
      }, (idx + 1) * 240);
    });
  }, [
    currentColdCtx,
    historyFrames,
    cardState.kind,
    clearTimers,
    pauseTimer,
    schedule,
    resumeTimer,
  ]);

  const renderDeckDetails = (
    deck: (typeof OPENINGS_REGISTRY)[number],
    closeMenu: () => void
  ) => (
    <div className="mt-1 space-y-0.5 pl-1">
      <div className="px-2 pb-0.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)]/80 uppercase">
        Группы
      </div>
      {deck.defenseGroups.map((grp) => {
        const active =
          trainingScope.kind === 'group' &&
          trainingScope.group === grp.id &&
          (!trainingScope.openingId || trainingScope.openingId === deck.id);
        return (
          <button
            key={`${deck.id}-${grp.id}`}
            type="button"
            onClick={() => {
              handleSelectScope({
                kind: 'group',
                group: grp.id,
                openingId: deck.id,
              });
              closeMenu();
            }}
            className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs transition ${
              active
                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
            }`}
          >
            <span>{grp.label}</span>
          </button>
        );
      })}

      <div className="mt-1 px-2 pb-0.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)]/80 uppercase">
        Ветки
      </div>
      {deck.branches.map((branch) => {
        const active =
          trainingScope.kind === 'branch' &&
          trainingScope.branchId === branch.id;
        return (
          <button
            key={branch.id}
            type="button"
            onClick={() => {
              handleSelectScope({
                kind: 'branch',
                branchId: branch.id,
                openingId: deck.id,
              });
              closeMenu();
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs transition ${
              active
                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
            }`}
          >
            <span className="truncate">{branch.shortName}</span>
            <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
              Ст.{branch.tier} · ~{branch.poolShare}%
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderScopeTree = (closeMenu: () => void) => (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => {
          handleSelectScope({ kind: 'all' });
          closeMenu();
        }}
        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
          trainingScope.kind === 'all'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
        }`}
      >
        <span>
          {OPENINGS_REGISTRY.length > 1
            ? 'Все активные дебюты (микс)'
            : 'Весь репертуар (по ступеням)'}
        </span>
        <span className="font-mono text-[10px] text-[var(--text-muted)]">
          {activeBranches.length} вет.
        </span>
      </button>

      {OPENING_FAMILIES.map((family) => {
        const familyDecks = getDecksInFamily(family.id);
        if (familyDecks.length === 0) return null;
        const enabledList =
          profile.enabledOpeningIds && profile.enabledOpeningIds.length > 0
            ? profile.enabledOpeningIds
            : OPENINGS_REGISTRY.map((d) => d.id);
        const nowDate = new Date(nowMs);

        if (familyDecks.length === 1) {
          const deck = familyDecks[0];
          const isDeckEnabled = enabledList.includes(deck.id);
          const isDeckActive =
            (trainingScope.kind === 'opening' &&
              trainingScope.openingId === deck.id) ||
            (trainingScope.kind === 'family' &&
              trainingScope.familyId === family.id);
          const deckStats = getOpeningMasteryStats(
            deck.id,
            progress,
            nowDate,
            profile
          );
          const isExpanded = Boolean(expandedSystems[deck.id]);

          return (
            <div
              key={family.id}
              className="rounded-lg border border-[var(--border-subtle)]/70 bg-[var(--bg-deep)]/40 p-1.5"
            >
              <div className="flex items-center gap-1.5">
                {OPENINGS_REGISTRY.length > 1 && onToggleEnabledOpening && (
                  <input
                    type="checkbox"
                    checked={isDeckEnabled}
                    aria-label={`Включить дебют ${deck.title}`}
                    onChange={() => onToggleEnabledOpening(deck.id)}
                    className="h-3.5 w-3.5 shrink-0 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleSelectScope({ kind: 'opening', openingId: deck.id });
                    closeMenu();
                  }}
                  className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs font-semibold transition ${
                    isDeckActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                  }`}
                >
                  <span className="truncate">
                    {family.playerColor === 'white' ? '♔' : '♚'} {deck.title}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                    {deckStats.learned}/{deckStats.total}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Показать группы и ветки: ${deck.title}`}
                  onClick={() =>
                    setExpandedSystems((prev) => ({
                      ...prev,
                      [deck.id]: !isExpanded,
                    }))
                  }
                  className="shrink-0 rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              {isExpanded && renderDeckDetails(deck, closeMenu)}
            </div>
          );
        }

        const allFamilyEnabled = familyDecks.every((d) =>
          enabledList.includes(d.id)
        );
        const someFamilyEnabled = familyDecks.some((d) =>
          enabledList.includes(d.id)
        );
        const isFamilyActive =
          trainingScope.kind === 'family' &&
          trainingScope.familyId === family.id;
        const familyStats = getFamilyMasteryStats(
          family.id,
          progress,
          nowDate,
          profile
        );
        const isFamilyExpanded = Boolean(expandedFamilies[family.id]);

        return (
          <div
            key={family.id}
            className="rounded-lg border border-[var(--border-subtle)]/70 bg-[var(--bg-deep)]/40 p-1.5"
          >
            <div className="flex items-center gap-1.5">
              {onToggleEnabledFamily && (
                <input
                  type="checkbox"
                  checked={allFamilyEnabled}
                  ref={(el) => {
                    if (el) {
                      el.indeterminate =
                        someFamilyEnabled && !allFamilyEnabled;
                    }
                  }}
                  aria-label={`Включить все системы: ${family.title}`}
                  onChange={() => onToggleEnabledFamily(family.id)}
                  className="h-3.5 w-3.5 shrink-0 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  handleSelectScope({
                    kind: 'family',
                    familyId: family.id,
                  });
                  closeMenu();
                }}
                className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs font-semibold transition ${
                  isFamilyActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                }`}
              >
                <span className="truncate">
                  {family.playerColor === 'white' ? '♔' : '♚'} {family.title}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                  {familyStats.learned}/{familyStats.total}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Развернуть системы: ${family.title}`}
                onClick={() =>
                  setExpandedFamilies((prev) => ({
                    ...prev,
                    [family.id]: !isFamilyExpanded,
                  }))
                }
                className="shrink-0 rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
              >
                {isFamilyExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {isFamilyExpanded && (
              <div className="mt-1.5 space-y-1 border-l border-[var(--border-subtle)] pl-2.5">
                {familyDecks.map((deck) => {
                  const isDeckEnabled = enabledList.includes(deck.id);
                  const isDeckActive =
                    trainingScope.kind === 'opening' &&
                    trainingScope.openingId === deck.id;
                  const deckStats = getOpeningMasteryStats(
                    deck.id,
                    progress,
                    nowDate,
                    profile
                  );
                  const isSystemExpanded = Boolean(expandedSystems[deck.id]);

                  return (
                    <div
                      key={deck.id}
                      className="rounded-md bg-[var(--bg-surface)]/55 p-1"
                    >
                      <div className="flex items-center gap-1.5">
                        {onToggleEnabledOpening && (
                          <input
                            type="checkbox"
                            checked={isDeckEnabled}
                            aria-label={`Включить систему ${deck.title}`}
                            onChange={() => onToggleEnabledOpening(deck.id)}
                            className="h-3.5 w-3.5 shrink-0 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectScope({
                              kind: 'opening',
                              openingId: deck.id,
                            });
                            closeMenu();
                          }}
                          className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-xs font-medium transition ${
                            isDeckActive
                              ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                          }`}
                        >
                          <span className="truncate">{deck.shortTitle}</span>
                          <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                            {deckStats.learned}/{deckStats.total}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Показать ветки: ${deck.shortTitle}`}
                          onClick={() =>
                            setExpandedSystems((prev) => ({
                              ...prev,
                              [deck.id]: !isSystemExpanded,
                            }))
                          }
                          className="shrink-0 rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
                        >
                          {isSystemExpanded ? (
                            <ChevronDown className="h-3 w-3" />
                          ) : (
                            <ChevronRight className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      {isSystemExpanded && renderDeckDetails(deck, closeMenu)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const isBoardScreenActive =
    Boolean(currentCard) &&
    ((!isPlanCheckCard && Boolean(currentNode && currentColdCtx)) ||
      (isPlanCheckCard && Boolean(activePlan && activePlanBranch)));

  const renderDesktopPanelHeader = () => (
    <div className="hidden shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:block">
      <div className="space-y-2 px-3.5 py-2.5">
        {/* Режим + компактные счётчики */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
              <Brain className="h-3 w-3" />
              FSRS
            </span>
            <button
              type="button"
              onClick={onSwitchToBlitz}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
            >
              <Zap className="h-3 w-3" />
              Блиц 60с
            </button>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span title="К повторению">
              Повт{' '}
              <strong
                className={
                  scheduleSummary.dueNowCount > 0
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--success)]'
                }
              >
                {scheduleSummary.dueNowCount}
              </strong>
            </span>
            <span className="opacity-30">·</span>
            <span title="Новые сегодня">
              Нов{' '}
              <strong className="text-[var(--info)]">
                {scheduleSummary.remainingNewToday}
              </strong>
            </span>
            <span className="opacity-30">·</span>
            <button
              type="button"
              onClick={() => {
                setNowMs(Date.now());
                setScheduleModalOpen(true);
              }}
              title="На консолидации — расписание памяти FSRS"
              className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
            >
              <Lock className="h-3 w-3 opacity-75" />
              {scheduleSummary.lockedCount}
            </button>
            <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--accent)]">
              <Flame className="h-3 w-3" />
              {streakStats.currentStreak}д
            </span>
          </div>
        </div>

        {/* Область + Настройки + Обновить */}
        <div className="flex items-center justify-between gap-1.5">
          <div ref={scopeMenuRef} className="relative min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setScopeMenuOpen((o) => !o)}
              className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                trainingScope.kind !== 'all'
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Target className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                <span className="truncate">{getScopeLabel(trainingScope)}</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            </button>

            {scopeMenuOpen && (
              <div className="absolute right-0 left-0 z-40 mt-1.5 max-h-[420px] overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-2xl shadow-black/50">
                {renderScopeTree(() => setScopeMenuOpen(false))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDesktopSettingsOpen((v) => !v)}
            title="Настройки тренировки"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              desktopSettingsOpen
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Настройки</span>
          </button>

          <button
            type="button"
            onClick={() => startScientificSession()}
            title="Обновить очередь по расписанию FSRS"
            aria-label="Обновить очередь"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1.5 text-[var(--text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Выдвижная компактная панель настроек */}
        {desktopSettingsOpen && (
          <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--text-muted)]">Проверка:</span>
              <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => handleToggleStrictness('strict')}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                    strictness === 'strict'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Строго
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStrictness('flexible')}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                    strictness === 'flexible'
                      ? 'bg-[var(--success-soft)] text-[var(--success)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Гибкий
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--text-muted)]">Новых/день:</span>
              <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                {DAILY_NEW_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onSetDailyNewLimit(preset)}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                      activeNewLimit === preset
                        ? 'bg-[var(--info-soft)] text-[var(--info)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1 text-[11px] text-[var(--text-muted)]">Формат:</div>
              <div className="flex flex-wrap gap-1">
                {FORMAT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectFormat(opt.value)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      trainingFormat === opt.value
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {trainingScope.kind !== 'all' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-muted)]">Фокус:</span>
                <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                  <button
                    type="button"
                    onClick={() => handleToggleInterleave(true)}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      interleave8020
                        ? 'bg-[var(--info-soft)] text-[var(--info)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Микс 80/20
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleInterleave(false)}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      !interleave8020
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    100% ветка
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Прогресс сессии */}
      <div className="h-[3px] w-full bg-[var(--bg-surface-2)]">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-300"
          style={{ width: `${sessionProgressPct}%` }}
        />
      </div>
    </div>
  );

  return (
    <div
      className={`flex flex-col gap-2.5 lg:h-full lg:gap-0 ${
        isBoardScreenActive
          ? 'lg:overflow-hidden'
          : 'lg:overflow-y-auto lg:px-6 lg:py-6'
      }`}
    >
      {/* Мобильная 1-строчная полоса HUD (до lg) */}
      <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 lg:hidden">
        <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
          <span>
            Повт{' '}
            <strong
              className={
                scheduleSummary.dueNowCount > 0
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--success)]'
              }
            >
              {scheduleSummary.dueNowCount}
            </strong>
          </span>
          <span className="opacity-35">·</span>
          <span>
            Нов <strong className="text-[var(--info)]">{scheduleSummary.remainingNewToday}</strong>
          </span>
          <span className="opacity-35">·</span>
          <button
            type="button"
            onClick={() => {
              setNowMs(Date.now());
              setScheduleModalOpen(true);
            }}
            title="Расписание памяти FSRS"
            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <Lock className="h-2.5 w-2.5 opacity-70" />
            {scheduleSummary.lockedCount}
          </button>
          <span className="opacity-35">·</span>
          <span className="inline-flex items-center gap-0.5 text-[var(--accent)]">
            <Flame className="h-3 w-3" />
            {streakStats.currentStreak}д
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onSwitchToBlitz}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--info-border)] bg-[var(--info-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--info)]"
          >
            <Zap className="h-3 w-3" />
            Блиц
          </button>
          <button
            type="button"
            onClick={() => setMobileSettingsOpen(true)}
            aria-label="Настройки тренировки"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              trainingScope.kind !== 'all'
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Настройки
          </button>
        </div>
      </div>

      {/* Десктоп-панель статистики и настроек (только на экране завершения/сна) */}
      {!isBoardScreenActive && (
        <div className="hidden flex-col gap-3 lg:mx-auto lg:mb-5 lg:flex lg:w-full lg:max-w-5xl">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
                <Brain className="h-3.5 w-3.5" />
                Умная FSRS
              </span>
              <button
                type="button"
                onClick={onSwitchToBlitz}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
              >
                <Zap className="h-3.5 w-3.5" />
                Блиц-интуиция (60с)
              </button>
            </div>
          </div>

          <section className="grid grid-cols-6 gap-2.5">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-muted)]">
            К повторению
          </div>
          <div
            className={`mt-0.5 font-mono text-lg font-bold ${
              scheduleSummary.dueNowCount > 0
                ? 'text-[var(--accent)]'
                : 'text-[var(--success)]'
            }`}
          >
            {scheduleSummary.dueNowCount}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-muted)]">
            Новые сегодня
          </div>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 font-mono">
            <span className="text-lg font-bold text-[var(--info)]">
              {scheduleSummary.remainingNewToday} из {dailyNewTotalAllowed}
            </span>
            <span className="text-[10px] text-[var(--text-muted)]/75">
              в базе ещё {scheduleSummary.totalUnseenNew}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setNowMs(Date.now());
            setScheduleModalOpen(true);
          }}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition hover:border-[var(--accent-border)]"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3 opacity-70" />
              На консолидации
            </span>
            <Calendar className="h-3 w-3 text-[var(--accent)] opacity-80" />
          </div>
          <div className="mt-0.5 font-mono text-lg font-bold text-[var(--text-primary)]">
            {scheduleSummary.lockedCount}
          </div>
        </button>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-muted)]">Закреплено</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-[var(--success)]">
            {masteryStats.masteredCount}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-[var(--text-muted)]">Серия / Цель</div>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-sm font-bold">
            <span className="inline-flex items-center gap-1 text-[var(--accent)]">
              <Flame className="h-3.5 w-3.5" />
              {streakStats.currentStreak}д
            </span>
            <span className="text-[var(--text-muted)]/45">·</span>
            <span className="text-[var(--text-primary)]">
              {streakStats.todayReviews}/{streakStats.dailyGoal}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Сессия</div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${sessionProgressPct}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => startScientificSession()}
            title="Обновить очередь по расписанию FSRS"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-2 text-[var(--text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <SlidersHorizontal className="h-3.5 w-3.5 opacity-70" />
              Проверка:
            </span>
            <div
              role="group"
              aria-label="Строгость проверки"
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5"
            >
              <button
                type="button"
                onClick={() => handleToggleStrictness('strict')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  strictness === 'strict'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Строго по репертуару
              </button>
              <button
                type="button"
                onClick={() => handleToggleStrictness('flexible')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  strictness === 'flexible'
                    ? 'bg-[var(--success-soft)] text-[var(--success)] ring-1 ring-[var(--success-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Гибкий (по смыслу)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span>Лимит новых:</span>
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
              {DAILY_NEW_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onSetDailyNewLimit(preset)}
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold transition ${
                    activeNewLimit === preset
                      ? 'bg-[var(--info-soft)] text-[var(--info)] ring-1 ring-[var(--info-border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset}/д
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Область изучения, 80/20 микс и формат карточек */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <div ref={scopeMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setScopeMenuOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  trainingScope.kind !== 'all'
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <Target className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Область: {getScopeLabel(trainingScope)}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>

              {scopeMenuOpen && (
                <div className="absolute left-0 z-30 mt-1.5 max-h-[440px] w-84 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-2xl shadow-black/40">
                  {renderScopeTree(() => setScopeMenuOpen(false))}
                </div>
              )}
            </div>

            {trainingScope.kind !== 'all' && (
              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
                <button
                  type="button"
                  onClick={() => handleToggleInterleave(true)}
                  title="80% ходов из выбранной ветки + 20% проверка контекста из других изученных линий"
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    interleave8020
                      ? 'bg-[var(--info-soft)] text-[var(--info)] ring-1 ring-[var(--info-border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Микс 80/20 (рекомендуется)
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleInterleave(false)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    !interleave8020
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  100% только эта ветка
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <Layers className="h-3.5 w-3.5 opacity-70" />
              Формат:
            </span>
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectFormat(opt.value)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    trainingFormat === opt.value
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
        </div>
      )}

      {/* Баннер внеплановой разминки (на мобильных или над экраном завершения) */}
      {sessionMode === 'cram_dry_run' && currentCard && (
        <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1.5 text-center text-[11px] font-semibold text-[var(--accent)] lg:hidden">
          Внеплановая разминка · Расписание FSRS не изменяется
        </div>
      )}

      {/* Экран завершения или научная блокировка */}
      {!currentCard ||
      (!isPlanCheckCard && (!currentNode || !currentColdCtx)) ||
      (isPlanCheckCard && (!activePlan || !activePlanBranch)) ? (
        sessionMode === 'cram_dry_run' ? (
          <section className="mx-auto w-full max-w-2xl rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface)] p-5 sm:p-7">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-serif-title text-lg font-bold text-[var(--text-primary)]">
                  Внеплановая разминка завершена!
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Интервалы FSRS остались нетронутыми. Точность:{' '}
                  <span className="font-mono">{sessionSummary.accuracyPct}%</span>.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => startScientificSession()}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
              >
                Вернуться к расписанию
              </button>
              <button
                type="button"
                onClick={() => startDryRunSession(trainingScope.kind !== 'all')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Ещё разминка
              </button>
            </div>
          </section>
        ) : scheduleSummary.dueNowCount > 0 ||
          scheduleSummary.remainingNewToday > 0 ? (
          <section className="mx-auto w-full max-w-2xl rounded-2xl border border-[var(--success-border)] bg-[var(--bg-surface)] p-5 sm:p-7">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--success-soft)] text-[var(--success)] ring-1 ring-[var(--success-border)]">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-serif-title text-lg font-bold text-[var(--text-primary)]">
                  Порция пройдена!
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Новые позиции подаются порциями по 4, чтобы буфер Zero-Echo успел их закрепить. На сегодня осталось:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {scheduleSummary.dueNowCount} повт., {scheduleSummary.remainingNewToday} новых
                  </strong>
                  .
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Точность</div>
                <div className="mt-1 font-mono text-xl font-bold text-[var(--success)]">
                  {sessionSummary.accuracyPct}%
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Время</div>
                <div className="mt-1 font-mono text-xl font-bold text-[var(--info)]">
                  {formatLatencySeconds(sessionSummary.avgLatencyMs)}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Zero-Echo</div>
                <div className="mt-1 font-mono text-xl font-bold text-[var(--accent)]">
                  {sessionSummary.echoGraduatedCount}
                </div>
              </div>
            </div>

            {weakestBranchName && (
              <div className="mt-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs text-[var(--text-primary)]">
                Зона внимания:{' '}
                <strong className="font-semibold text-[var(--accent)]">
                  {weakestBranchName}
                </strong>{' '}
                — алгоритм FSRS вернёт эти позиции раньше.
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => startScientificSession()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)] sm:w-auto"
              >
                <Sparkles className="h-4 w-4" />
                Следующая порция ({scheduleSummary.dueNowCount} повт.,{' '}
                {scheduleSummary.remainingNewToday} новых)
              </button>
            </div>
          </section>
        ) : (
          /* Научный экран блокировки («Мозгу нужен сон») */
          <section className="mx-auto w-full max-w-3xl rounded-2xl border border-[var(--success-border)] bg-[var(--bg-surface)] p-5 sm:p-7">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--success-soft)] text-[var(--success)] ring-1 ring-[var(--success-border)]">
                {isShortIntradayWait ? (
                  <Clock className="h-5 w-5" />
                ) : (
                  <Moon className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="font-serif-title text-lg font-bold text-[var(--text-primary)]">
                  {isShortIntradayWait
                    ? 'Короткая пауза для памяти'
                    : 'План на сегодня выполнен! Мозгу нужен сон'}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
                  {isShortIntradayWait
                    ? 'Позиция на коротком шаге закрепления — дайте памяти немного «остыть», чтобы проверить реальное вспоминание.'
                    : 'Все активные позиции отправлены на интервальную паузу. Повторять их сейчас не нужно — именно сон и лёгкое подзабывание переводят дебют в долговременную память.'}
                </p>
              </div>
            </div>

            {msUntilNext !== null && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-[var(--text-primary)] sm:text-sm">
                  <Lock className="h-4 w-4 text-[var(--accent)]" />
                  {isShortIntradayWait ? (
                    <span>
                      Следующая проверка через{' '}
                      <strong className="font-mono text-base text-[var(--accent)]">
                        {formatShortCountdown(msUntilNext)}
                      </strong>{' '}
                      <span className="text-xs text-[var(--text-muted)]">
                        ({scheduleSummary.intradaySoonCount} поз.)
                      </span>
                    </span>
                  ) : (
                    <span>
                      Следующее повторение через{' '}
                      <strong className="font-mono text-[var(--accent)]">
                        {formatLongCountdown(msUntilNext)}
                      </strong>{' '}
                      <span className="text-xs text-[var(--text-muted)]">
                        · откроется {scheduleSummary.nextDueBatchCount} поз.
                      </span>
                    </span>
                  )}
                </div>

                {msUntilNext === 0 ? (
                  <button
                    type="button"
                    onClick={() => startScientificSession()}
                    className="rounded-lg bg-[var(--success-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--success-contrast)] transition hover:opacity-90"
                  >
                    Проверить сейчас
                  </button>
                ) : (
                  isShortIntradayWait &&
                  msUntilNext <= 15 * 60 * 1000 && (
                    <button
                      type="button"
                      onClick={startEarlyCheck}
                      className="text-xs font-medium text-[var(--info)] underline-offset-4 hover:underline"
                    >
                      Проверить чуть раньше
                    </button>
                  )
                )}
              </div>
            )}

            {!isShortIntradayWait && (
              <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-4">
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Calendar className="h-3.5 w-3.5 text-[var(--info)]" />
                  Прогноз повторений на 7 дней
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {scheduleSummary.forecast7Days.map((day) => {
                    const heightPct =
                      day.count > 0
                        ? Math.max(18, Math.round((day.count / maxForecastCount) * 100))
                        : 6;
                    return (
                      <div
                        key={day.dateKey}
                        className="flex flex-col items-center gap-1"
                      >
                        <span className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                          {day.count}
                        </span>
                        <div className="flex h-12 w-full items-end justify-center rounded bg-[var(--bg-surface)] p-1">
                          <div
                            className={`w-full rounded-sm transition-all ${
                              day.count > 0 ? 'bg-[var(--info)]' : 'bg-[var(--bg-surface-2)]'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onSwitchToSparring}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--info)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition hover:opacity-90"
              >
                <Swords className="h-4 w-4" />
                Сыграть Спарринг
              </button>
              <button
                type="button"
                onClick={onSwitchToBlitz}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
              >
                <Zap className="h-4 w-4" />
                Блиц-интуиция (60с)
              </button>
              {trainingScope.kind !== 'all' && (
                <button
                  type="button"
                  onClick={() => handleSelectScope({ kind: 'all' })}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
                >
                  Показать весь репертуар
                </button>
              )}
            </div>

            {(masteryStats.learnedCount > 0 ||
              trainingScope.kind !== 'all' ||
              scheduleSummary.totalUnseenNew > 0) && (
              <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">
                <div className="mb-2 text-[11px] font-medium text-[var(--text-muted)]">
                  Дополнительно (для желающих):
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {trainingScope.kind !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => startDryRunSession(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent-soft)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Отработать ветку вне плана (без сдвига FSRS)
                    </button>
                  ) : (
                    masteryStats.learnedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => startDryRunSession(false)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-border)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5 text-[var(--accent)]" />
                        Внеплановая разминка (без сдвига FSRS)
                      </button>
                    )
                  )}

                  {scheduleSummary.totalUnseenNew > 0 && (
                    <button
                      type="button"
                      onClick={handleUnlockExtraFour}
                      title="Увеличение дневной нормы может повысить путаницу между ветками"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Plus className="h-3.5 w-3.5 text-[var(--info)]" />
                      Открыть +4 новых на сегодня
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )
      ) : isPlanCheckCard && activePlan && activePlanBranch ? (
        <div className="flex flex-col gap-2.5 lg:h-full lg:flex-row lg:gap-0 lg:overflow-hidden">
          <div className="desktop-board-stage lg:flex lg:h-full lg:min-w-0 lg:flex-1 lg:flex-col lg:items-center lg:justify-center lg:px-4 lg:py-2.5">
            <div className="desktop-board-slot mx-auto w-[min(100%,calc(100dvh-355px))] min-w-[236px] lg:mx-0 lg:flex lg:w-auto lg:max-w-none lg:flex-col lg:gap-1.5">
              {/* Верхняя полоса доски (десктоп) */}
              <div className="hidden h-8 items-center justify-between gap-2 px-1 text-xs lg:flex">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                    <Compass className="h-3 w-3" />
                    Скан плана
                  </span>
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {activePlanBranch.shortName}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {activePlanBranch.eco} · {activePlayerColor === 'white' ? '♔ Белые' : '♚ Чёрные'}
                </span>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 sm:p-2 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
                <ChessBoard
                  fen={displayFen}
                  orientation={activePlayerColor}
                  playerColor={activePlayerColor}
                  interactive={false}
                  turnColor={activePlayerColor === 'white' ? 'black' : 'white'}
                  lastMove={displayLastMove}
                  dests={new Map()}
                  autoShapes={isInspectingHistory ? [] : autoShapes}
                  onMove={() => {}}
                />
                <div className="mt-1.5 flex items-center justify-between px-1 text-xs text-[var(--text-muted)] lg:mt-1 lg:h-8">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isInspectingHistory ? (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                        <span>
                          История:{' '}
                          {historyFrames[inspectPly]?.moveNumber
                            ? `ход ${historyFrames[inspectPly].moveNumber}`
                            : 'старт'}{' '}
                          ({inspectPly}/{targetPly})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStepHistory(null)}
                          className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)]"
                        >
                          К позиции
                        </button>
                      </span>
                    ) : (
                      <span>Позиция на 10-м ходу · {activePlanBranch.eco}</span>
                    )}
                  </div>

                  {/* Ревинд-кластер */}
                  <div className="inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
                    <button
                      type="button"
                      title="К 1-му ходу (Home)"
                      disabled={(inspectPly ?? targetPly) === 0}
                      onClick={() => handleStepHistory(0)}
                      className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      ⏮
                    </button>
                    <button
                      type="button"
                      title="Ход назад (←)"
                      disabled={(inspectPly ?? targetPly) === 0}
                      onClick={() =>
                        handleStepHistory((inspectPly ?? targetPly) - 1)
                      }
                      className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      title="Ход вперёд (→)"
                      disabled={(inspectPly ?? targetPly) >= targetPly}
                      onClick={() => {
                        const cur = inspectPly ?? targetPly;
                        handleStepHistory(cur + 1 >= targetPly ? null : cur + 1);
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      title="К позиции (End)"
                      disabled={(inspectPly ?? targetPly) >= targetPly}
                      onClick={() => handleStepHistory(null)}
                      className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      ⏭
                    </button>
                  </div>

                  <span className="font-mono text-[11px] text-[var(--success)]">
                    Скан плана
                  </span>
                </div>
              </div>
            </div>
          </div>

          <aside className="flex flex-col lg:h-full lg:w-[390px] lg:shrink-0 lg:border-l lg:border-[var(--border-subtle)] lg:bg-[var(--bg-surface)] xl:w-[430px]">
            {renderDesktopPanelHeader()}
            <div className="rounded-xl border border-[var(--success-border)] bg-[var(--bg-surface)] p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:rounded-none lg:border-0 lg:p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                  <Compass className="h-3 w-3" />
                  Скан плана
                </span>
                <span className="rounded bg-[var(--bg-surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                  {activePlanBranch.shortName}
                </span>
              </div>

              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                {activePlan.structureName}
              </div>
            {(() => {
              const displayQuiz =
                activePlanQuizState?.branchId === currentCard.branchId
                  ? activePlanQuizState.quiz
                  : activePlan.planQuiz;
              return (
                <>
                  <h2 className="font-serif-title mt-0.5 text-sm font-semibold text-[var(--text-primary)] lg:text-base">
                    {displayQuiz.question}
                  </h2>

                  <div className="mt-2.5 space-y-1.5 lg:mt-4 lg:space-y-2">
                    {displayQuiz.options.map((opt, idx) => {
                      const isPicked = planCheckSelectedIdx === idx;
                      const isCorrect = idx === displayQuiz.correctIndex;
                      const answered = planCheckSelectedIdx !== null;

                      return (
                        <div key={idx}>
                          <button
                            type="button"
                            disabled={answered}
                            onClick={() => {
                              setPlanCheckSelectedIdx(idx);
                              onRecordPlanQuiz(
                                currentCard.branchId,
                                isCorrect,
                                activePlanQuizState?.questionIndex
                              );
                              onRecordActivity({
                                reviews: 1,
                                correct: isCorrect ? 1 : 0,
                              });
                              playMoveSound(
                                isCorrect ? 'success' : 'error',
                                mutedRef.current
                              );
                              setCardState({
                                kind: 'solved',
                                isTeachStep: false,
                                badgeText: isCorrect
                                  ? 'План распознан верно!'
                                  : 'Изучите стрелки главного прорыва на доске',
                              });
                            }}
                            className={`w-full rounded-lg border px-3 py-2 text-left text-xs leading-snug transition lg:px-3.5 lg:py-2.5 ${
                              !answered
                                ? 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-surface-2)]'
                                : isCorrect
                                  ? 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]'
                                  : isPicked
                                    ? 'border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-deep)]/70 text-[var(--text-muted)]/60'
                            }`}
                          >
                            {opt.label}
                          </button>
                          {answered && (isPicked || isCorrect) && (
                            <p
                              className={`mt-1 px-1 text-[11px] leading-snug ${
                                isCorrect
                                  ? 'text-[var(--success)]'
                                  : 'text-[var(--danger)]'
                              }`}
                            >
                              {opt.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}

            {cardState.kind === 'solved' && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--success-border)] bg-[var(--success-soft)] p-2.5 lg:hidden">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{cardState.badgeText}</span>
                </div>
                <button
                  type="button"
                  onClick={handleAdvanceNext}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--success-bg)] px-4 py-2 text-xs font-semibold text-[var(--success-contrast)] transition hover:opacity-90 sm:w-auto"
                >
                  Дальше
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            </div>

            {cardState.kind === 'solved' && (
              <div className="hidden shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:flex">
                <span className="flex items-center gap-1.5 truncate text-xs font-semibold text-[var(--success)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">{cardState.badgeText}</span>
                </span>
                <button
                  type="button"
                  onClick={handleAdvanceNext}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--success-bg)] px-4 py-2 text-xs font-semibold text-[var(--success-contrast)] transition hover:opacity-90"
                >
                  Дальше (Enter)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </aside>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 lg:h-full lg:flex-row lg:gap-0 lg:overflow-hidden">
          {/* Сверхкомпактная строка контекста прямо над доской на мобильных (28px) */}
          <div className="flex h-7 items-center justify-between gap-2 px-0.5 lg:hidden">
            <div className="flex min-w-0 items-center gap-1.5">
              {isChunkCard && currentCard.chunkNodeIds ? (
                <span className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                  <span>
                    Связка {chunkStepIndex + 1}/{currentCard.chunkNodeIds.length}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    {currentCard.chunkNodeIds.map((_, dotIdx) => (
                      <span
                        key={dotIdx}
                        className={`h-1.5 w-1.5 rounded-full ${
                          dotIdx < chunkResults.length
                            ? chunkResults[dotIdx].clean
                              ? 'bg-[var(--success)]'
                              : 'bg-[var(--accent)]'
                            : dotIdx === chunkStepIndex
                              ? 'bg-[var(--accent)]'
                              : 'bg-[var(--text-muted)]/35'
                        }`}
                      />
                    ))}
                  </span>
                </span>
              ) : currentCard.phase === 'teach' ? (
                <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                  Новая идея
                </span>
              ) : currentCard.phase === 'echo' ? (
                <span className="rounded bg-[var(--info-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--info)]">
                  Zero-Echo
                </span>
              ) : (
                <span className="rounded bg-[var(--success-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                  {sessionMode === 'cram_dry_run' ? 'Разминка' : 'Повтор'}
                </span>
              )}

              {currentCard.isContextCheck && (
                <span className="rounded bg-[var(--info-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--info)]">
                  Контекст
                </span>
              )}

              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                Ход {currentColdCtx!.moveNumber} ·{' '}
                <LiveStopwatch
                  active={
                    cardState.kind === 'awaiting-move' ||
                    cardState.kind === 'good_alt'
                  }
                  timerStartRef={timerStartRef}
                  pauseStartedAtRef={pauseStartedAtRef}
                  frozenMs={elapsedMs}
                />
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {currentCard.phase === 'teach' && teachMovePathText && (
                <button
                  type="button"
                  disabled={isReplayingPath || cardState.kind === 'solved'}
                  onClick={handleReplayFromStart}
                  className="inline-flex items-center gap-1 rounded border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] disabled:opacity-40"
                >
                  <Play className="h-2.5 w-2.5" />
                  С 1-го
                </button>
              )}
              {(isChunkCard || currentCard.phase !== 'teach') &&
                cardState.kind !== 'solved' && (
                  <button
                    type="button"
                    disabled={
                      cardState.kind !== 'awaiting-move' &&
                      cardState.kind !== 'good_alt'
                    }
                    onClick={handleHint}
                    className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] disabled:opacity-40"
                  >
                    <HelpCircle className="h-3 w-3" />
                    Подсказка
                  </button>
                )}
              <button
                type="button"
                onClick={() => setShowBranchLabel((v) => !v)}
                aria-label="Показать ветку"
                className="inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-[var(--text-muted)]"
              >
                {showBranchLabel ? (
                  <EyeOff className="h-3 w-3" />
                ) : (
                  <Eye className="h-3 w-3" />
                )}
              </button>
            </div>
          </div>

          {/* Доска */}
          <div className="desktop-board-stage lg:flex lg:h-full lg:min-w-0 lg:flex-1 lg:flex-col lg:items-center lg:justify-center lg:px-4 lg:py-2.5">
            <div className="desktop-board-slot mx-auto w-[min(100%,calc(100dvh-330px))] min-w-[240px] lg:mx-0 lg:flex lg:w-auto lg:max-w-none lg:flex-col lg:gap-1.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 lg:mb-0 lg:h-8 lg:flex-nowrap lg:px-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  {hasMultipleColors && (
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        activePlayerColor === 'white'
                          ? 'bg-[var(--bg-surface-2)] text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-muted)] ring-1 ring-[var(--border-strong)]'
                      }`}
                    >
                      {activePlayerColor === 'white' ? '♔ Белыми' : '♚ Чёрными'}
                    </span>
                  )}
                  {isSharedFen && activeDeckForCard && (
                    <span className="rounded-md bg-[var(--info-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--info)] ring-1 ring-[var(--info-border)]">
                      Колода: {activeDeckForCard.shortTitle}
                    </span>
                  )}
                  {sessionMode === 'cram_dry_run' && (
                    <span className="hidden rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] lg:inline-flex">
                      Внеплановая разминка
                    </span>
                  )}
                </div>
                <span className="hidden items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)] lg:inline-flex">
                  <Clock className="h-3 w-3 opacity-70" />
                  <LiveStopwatch
                    active={
                      cardState.kind === 'awaiting-move' ||
                      cardState.kind === 'good_alt'
                    }
                    timerStartRef={timerStartRef}
                    pauseStartedAtRef={pauseStartedAtRef}
                    frozenMs={elapsedMs}
                  />
                </span>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 sm:p-2 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
              <ChessBoard
                fen={displayFen}
                orientation={activePlayerColor}
                playerColor={activePlayerColor}
                interactive={displayDests.size > 0}
                turnColor={turnColor}
                movableColor={displayMovable}
                dests={displayDests}
                lastMove={displayLastMove}
                check={checkColor}
                autoShapes={displayShapes}
                onMove={handleMove}
              />

              <div className="mt-2 flex items-center justify-between px-1 text-xs text-[var(--text-muted)]">
                <div className="flex min-w-0 items-center gap-1.5">
                  {isInspectingHistory ? (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                      <span>
                        История:{' '}
                        {historyFrames[inspectPly]?.moveNumber
                          ? `ход ${historyFrames[inspectPly].moveNumber}`
                          : 'старт'}{' '}
                        ({inspectPly}/{targetPly})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStepHistory(null)}
                        className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)]"
                      >
                        К позиции
                      </button>
                    </span>
                  ) : (
                    <span>
                      Ход {currentColdCtx!.moveNumber} ·{' '}
                      <strong className="text-[var(--text-primary)]">
                        {activePlayerColor === 'white'
                          ? '♔ Ход белых'
                          : '♚ Ход чёрных'}
                      </strong>
                    </span>
                  )}
                </div>

                {/* Ревинд-кластер */}
                <div className="inline-flex items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
                  <button
                    type="button"
                    title="К 1-му ходу (Home)"
                    disabled={(inspectPly ?? targetPly) === 0}
                    onClick={() => handleStepHistory(0)}
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    ⏮
                  </button>
                  <button
                    type="button"
                    title="Ход назад (←)"
                    disabled={(inspectPly ?? targetPly) === 0}
                    onClick={() =>
                      handleStepHistory((inspectPly ?? targetPly) - 1)
                    }
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    title="Ход вперёд (→)"
                    disabled={(inspectPly ?? targetPly) >= targetPly}
                    onClick={() => {
                      const cur = inspectPly ?? targetPly;
                      handleStepHistory(cur + 1 >= targetPly ? null : cur + 1);
                    }}
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    ▶
                  </button>
                  <button
                    type="button"
                    title="К активной позиции (End)"
                    disabled={(inspectPly ?? targetPly) >= targetPly}
                    onClick={() => handleStepHistory(null)}
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    ⏭
                  </button>
                </div>

                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)] lg:hidden">
                  <Clock className="h-3 w-3 opacity-70" />
                  <LiveStopwatch
                    active={
                      cardState.kind === 'awaiting-move' ||
                      cardState.kind === 'good_alt'
                    }
                    timerStartRef={timerStartRef}
                    pauseStartedAtRef={pauseStartedAtRef}
                    frozenMs={elapsedMs}
                  />
                </span>
              </div>
            </div>
            </div>
          </div>

          {/* Панель активной карточки */}
          <aside className="flex flex-col gap-3 lg:h-full lg:w-[390px] lg:shrink-0 lg:gap-0 lg:border-l lg:border-[var(--border-subtle)] lg:bg-[var(--bg-surface)] xl:w-[430px]">
            {renderDesktopPanelHeader()}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:rounded-none lg:border-0 lg:p-4">
              <div className="mb-3 hidden flex-wrap items-center justify-between gap-2 lg:flex">
                <div className="flex flex-wrap items-center gap-2">
                  {isChunkCard && currentCard.chunkNodeIds ? (
                    <span className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
                      <span>
                        Связка {currentCard.chunkNodeIds.length} ходов · Ходы{' '}
                        {getColdStartEntry(currentCard.chunkNodeIds[0])?.moveNumber}–
                        {getColdStartEntry(
                          currentCard.chunkNodeIds[
                            currentCard.chunkNodeIds.length - 1
                          ]
                        )?.moveNumber}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {currentCard.chunkNodeIds.map((_, dotIdx) => (
                          <span
                            key={dotIdx}
                            className={`h-2 w-2 rounded-full ${
                              dotIdx < chunkResults.length
                                ? chunkResults[dotIdx].clean
                                  ? 'bg-[var(--success)]'
                                  : 'bg-[var(--accent)]'
                                : dotIdx === chunkStepIndex
                                  ? 'bg-[var(--accent)] ring-2 ring-[var(--accent-border)]'
                                  : 'bg-[var(--text-muted)]/35'
                            }`}
                          />
                        ))}
                      </span>
                    </span>
                  ) : currentCard.phase === 'teach' ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
                      <Lightbulb className="h-3.5 w-3.5" />
                      Новая идея
                    </span>
                  ) : currentCard.phase === 'echo' ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--info-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--info)] ring-1 ring-[var(--info-border)]">
                      <Brain className="h-3.5 w-3.5" />
                      Буфер памяти (Zero-Echo)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)] ring-1 ring-[var(--success-border)]">
                      {sessionMode === 'cram_dry_run' ? 'Разминка' : 'Повторение'}
                    </span>
                  )}

                  {currentCard.isContextCheck && (
                    <span className="rounded-md bg-[var(--info-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--info)] ring-1 ring-[var(--info-border)]">
                      Проверка контекста
                    </span>
                  )}

                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    Ход {currentColdCtx!.moveNumber}
                  </span>

                  {cardReasonBadge && (
                    <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {cardReasonBadge}
                    </span>
                  )}
                </div>

                {currentCard.phase !== 'teach' && (
                  <button
                    type="button"
                    onClick={() => setShowBranchLabel((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    {showBranchLabel ? (
                      <EyeOff className="h-3 w-3" />
                    ) : (
                      <Eye className="h-3 w-3" />
                    )}
                    {showBranchLabel ? 'Скрыть ветку' : 'Показывать ветку'}
                  </button>
                )}
              </div>

              {(cardReasonBadge ||
                currentCard.phase === 'teach' ||
                showBranchLabel ||
                cardState.kind === 'solved') && (
                <div
                  className={`mb-2 flex flex-wrap items-center gap-2 lg:mb-3 ${
                    currentCard.phase !== 'teach' &&
                    !showBranchLabel &&
                    cardState.kind !== 'solved'
                      ? 'lg:hidden'
                      : ''
                  }`}
                >
                  {(currentCard.phase === 'teach' ||
                    showBranchLabel ||
                    cardState.kind === 'solved') && (
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                      {getBranchById(currentCard.branchId)?.shortName ??
                        currentColdCtx!.branchName}
                    </span>
                  )}
                  {cardReasonBadge && (
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)] lg:hidden">
                      {cardReasonBadge}
                    </span>
                  )}
                </div>
              )}

              {currentCard.phase === 'teach' && teachMovePathText && (
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2.5 py-1.5 text-[11px]">
                  <span className="font-mono text-[var(--text-muted)]">
                    {teachMovePathText}
                  </span>
                  <button
                    type="button"
                    disabled={isReplayingPath || cardState.kind === 'solved'}
                    onClick={handleReplayFromStart}
                    className="hidden shrink-0 items-center gap-1 rounded border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] disabled:opacity-40 lg:inline-flex"
                  >
                    <Play className="h-2.5 w-2.5" />
                    Показать с 1-го хода
                  </button>
                </div>
              )}

              {cardState.kind === 'checking' && (
                <div className="mb-2.5 inline-flex items-center gap-2 rounded-lg border border-[var(--info-border)] bg-[var(--info-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] lg:mb-4">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--info)]" />
                  Движок проверяет ход ({cardState.playedSan})...
                </div>
              )}

              {cardState.kind === 'good_alt' && (
                <div className="mb-2.5 rounded-lg border border-[var(--info-border)] bg-[var(--info-soft)] px-3 py-2 text-xs text-[var(--text-primary)] lg:mb-4 lg:px-4 lg:py-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--info)]">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    {cardState.attemptCount === 1
                      ? `Хороший ход (${cardState.playedSan}), без штрафа!`
                      : `Снова неплохой ход (${cardState.playedSan}), без штрафа`}
                  </div>
                  <p className="mt-1 leading-snug text-[var(--text-primary)]">
                    {cardState.attemptCount === 1 ? (
                      <>
                        В репертуаре другая идея:{' '}
                        <strong className="text-[var(--accent)]">
                          «{currentNode!.conceptTitle}»
                        </strong>
                        . Найдите ход под неё.
                      </>
                    ) : (
                      <>
                        Подсказка: посмотрите на{' '}
                        <strong className="text-[var(--accent)]">
                          подсвеченную фигуру
                        </strong>{' '}
                        для идеи «{currentNode!.conceptTitle}».
                      </>
                    )}
                  </p>
                  {cardState.note && (
                    <p className="mt-1 hidden text-[11px] leading-relaxed text-[var(--text-muted)] lg:block">
                      {cardState.note}
                    </p>
                  )}
                </div>
              )}

              {cardState.kind === 'refutation' && (
                <div className="mb-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3 lg:mb-4 lg:p-4">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)] lg:h-5 lg:w-5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)] lg:text-sm">
                        Ошибка:{' '}
                        <span className="font-mono text-[var(--danger)]">
                          {cardState.playedSan}
                        </span>{' '}
                        <span className="text-[var(--text-muted)]">→</span> Ответ:{' '}
                        <span className="font-mono text-[var(--text-primary)]">
                          {cardState.refutationSan}
                        </span>
                      </p>
                      <p className="mt-1 text-xs leading-snug text-[var(--text-primary)] lg:text-sm">
                        {cardState.reason}
                      </p>
                      <button
                        type="button"
                        onClick={handleTryAgain}
                        className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90 sm:w-auto"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Попробовать снова (откат)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {(!isChunkCard && currentCard.phase === 'teach') ||
              cardState.kind === 'solved' ? (
                <div>
                  {cardState.kind === 'solved' &&
                    cardState.flexibleAccepted && (
                      <div className="mb-2.5 rounded-lg border border-[var(--success-border)] bg-[var(--success-soft)] px-3 py-2 text-xs leading-snug text-[var(--text-primary)]">
                        <strong className="text-[var(--success)]">Засчитано!</strong>{' '}
                        Ход{' '}
                        <span className="font-mono font-semibold">
                          {cardState.flexibleAccepted.playedSan}
                        </span>{' '}
                        не хуже теории. Основной ход:{' '}
                        <strong className="font-mono text-[var(--accent)]">
                          {cardState.flexibleAccepted.expectedSan}
                        </strong>
                        .
                      </div>
                    )}

                  {isChunkCard && chunkResults.length === 3 ? (
                    <div className="mb-2.5 hidden space-y-1 rounded-lg border border-[var(--accent-border)] bg-[var(--bg-deep)] p-2.5 lg:block">
                      <div className="text-[11px] font-semibold text-[var(--accent)]">
                        Цепочка идей 3-ходовой связки:
                      </div>
                      {chunkResults.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 text-xs text-[var(--text-primary)]"
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              item.clean ? 'bg-[var(--success)]' : 'bg-[var(--accent)]'
                            }`}
                          />
                          <span className="font-mono font-semibold text-[var(--accent)]">
                            {item.san}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            — {item.conceptTitle}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <h2 className="font-serif-title text-sm font-semibold tracking-tight text-[var(--text-primary)] lg:text-base">
                    {currentNode!.conceptTitle}
                  </h2>
                  <p className="mt-1 text-xs leading-snug text-[var(--text-muted)] lg:mt-1.5 lg:text-sm lg:leading-relaxed">
                    {currentNode!.explanation}
                  </p>

                  {/* На десктопе «Почему именно этот ход?» всегда открыто; на мобильных — по тапу на чип */}
                  {currentNode!.whyNotAlternative && (
                    <>
                      <div className="mt-2.5 hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)] lg:block">
                        <span className="font-semibold text-[var(--accent)]">
                          Почему именно этот ход?{' '}
                        </span>
                        {currentNode!.whyNotAlternative}
                      </div>

                      {mobileWhyOpen && (
                        <div className="mt-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--text-muted)] lg:hidden">
                          <span className="font-semibold text-[var(--accent)]">
                            Почему?{' '}
                          </span>
                          {currentNode!.whyNotAlternative}
                        </div>
                      )}
                    </>
                  )}

                  {/* Заметки и чип «Почему?» */}
                  <div className="hidden lg:block">
                    <MnemonicNoteBox
                      key={currentNode!.id}
                      nodeId={currentNode!.id}
                      initialText={profile.notes[currentNode!.id]?.text ?? ''}
                      onSave={onSaveNote}
                    />
                  </div>

                  {currentNode!.whyNotAlternative && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 lg:hidden">
                      <button
                        type="button"
                        onClick={() => setMobileWhyOpen((v) => !v)}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-1 text-[11px] font-medium text-[var(--accent)]"
                      >
                        {mobileWhyOpen ? 'Скрыть «Почему?»' : 'Почему этот ход?'}
                      </button>
                    </div>
                  )}

                  {!isChunkCard &&
                    currentCard.phase === 'teach' &&
                    cardState.kind !== 'solved' && (
                      <div className="mt-2.5 flex items-center gap-2 text-xs text-[var(--accent)]">
                        <span className="rounded border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono font-semibold">
                          Сыграйте на доске: {currentNode!.moveNumber}.{' '}
                          {currentNode!.expectedMove?.san}
                        </span>
                      </div>
                    )}

                  {cardState.kind === 'solved' && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--success-border)] bg-[var(--success-soft)] p-2.5 lg:hidden">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{cardState.badgeText}</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAdvanceNext}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--success-bg)] px-4 py-2 text-xs font-semibold text-[var(--success-contrast)] transition hover:opacity-90 sm:w-auto"
                      >
                        Дальше
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:p-4">
                  <h2 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
                    {isChunkCard
                      ? `Шаг ${chunkStepIndex + 1}/3 связки — найдите точный ход ${
                          activePlayerColor === 'white' ? 'белых' : 'чёрных'
                        }`
                      : activePlayerColor === 'white'
                        ? 'Найдите сильнейший ход белых'
                        : 'Найдите сильнейший ход чёрных'}
                  </h2>
                  <p className="mt-1 text-xs leading-snug text-[var(--text-muted)] lg:text-sm">
                    {hintLevel === 0 &&
                      'Оцените позицию после ответа чёрных и сделайте ход на доске.'}
                    {hintLevel === 1 &&
                      'Подсказка 1/2: посмотрите на фигуру на подсвеченной клетке.'}
                    {hintLevel === 2 &&
                      'Подсказка 2/2: сыграйте по зелёной стрелке на доске.'}
                  </p>
                </div>
              )}
            </section>

            {/* Закреплённая нижняя панель действий на десктопе */}
            <div className="hidden shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:flex">
              {cardState.kind === 'solved' ? (
                <>
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">{cardState.badgeText}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleAdvanceNext}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--success-bg)] px-4 py-2 text-xs font-semibold text-[var(--success-contrast)] transition hover:opacity-90"
                  >
                    Дальше (Enter)
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : cardState.kind === 'refutation' ? (
                <button
                  type="button"
                  onClick={handleTryAgain}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-4 py-2 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Попробовать снова (откат)
                </button>
              ) : (isChunkCard || currentCard.phase !== 'teach') ? (
                <>
                  <span className="text-xs text-[var(--text-muted)]">
                    Сыграйте ход на доске
                  </span>
                  <button
                    type="button"
                    disabled={
                      cardState.kind !== 'awaiting-move' &&
                      cardState.kind !== 'good_alt'
                    }
                    onClick={handleHint}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-border)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
                    {hintLevel === 0
                      ? 'Подсказка (клетка)'
                      : hintLevel === 1
                        ? 'Подсказка (стрелка)'
                        : 'Подсказка показана'}
                  </button>
                </>
              ) : (
                <>
                  <span className="text-xs text-[var(--text-muted)]">
                    Режим обучения
                  </span>
                  {teachMovePathText && (
                    <button
                      type="button"
                      disabled={isReplayingPath}
                      onClick={handleReplayFromStart}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] disabled:opacity-45"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Показать с 1-го хода
                    </button>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Мобильная нижняя шторка настроек тренировки */}
      {mobileSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Настройки тренировки"
        >
          <div className="max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 pb-8 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <h3 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
                Настройки тренировки
              </h3>
              <button
                type="button"
                onClick={() => setMobileSettingsOpen(false)}
                aria-label="Закрыть настройки"
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                  Строгость проверки
                </div>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1">
                  <button
                    type="button"
                    onClick={() => handleToggleStrictness('strict')}
                    className={`rounded-md py-2 font-semibold transition ${
                      strictness === 'strict'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Строго по репертуару
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleStrictness('flexible')}
                    className={`rounded-md py-2 font-semibold transition ${
                      strictness === 'flexible'
                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Гибкий (по смыслу)
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                  Формат карточек
                </div>
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1">
                  {FORMAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelectFormat(opt.value)}
                      className={`flex-1 min-w-[58px] rounded-md py-1.5 text-center text-[11px] font-semibold transition ${
                        trainingFormat === opt.value
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                  Лимит новых карточек в день
                </div>
                <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1">
                  {DAILY_NEW_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onSetDailyNewLimit(preset)}
                      className={`rounded-md py-2 font-mono font-semibold transition ${
                        activeNewLimit === preset
                          ? 'bg-[var(--info-soft)] text-[var(--info)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {preset}/день
                    </button>
                  ))}
                </div>
              </div>

              {trainingScope.kind !== 'all' && (
                <div>
                  <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                    Режим фокуса
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1">
                    <button
                      type="button"
                      onClick={() => handleToggleInterleave(true)}
                      className={`rounded-md py-2 font-semibold transition ${
                        interleave8020
                          ? 'bg-[var(--info-soft)] text-[var(--info)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      Микс 80/20
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleInterleave(false)}
                      className={`rounded-md py-2 font-semibold transition ${
                        !interleave8020
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      100% только ветка
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                  Область изучения
                </div>
                <div className="max-h-[45dvh] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-2">
                  {renderScopeTree(() => setMobileSettingsOpen(false))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <MemoryScheduleModal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        progress={progress}
        nodeIds={activeScopeNodes}
        scheduleSummary={scheduleSummary}
        scopeLabel={getScopeLabel(trainingScope)}
        nowMs={nowMs}
      />
    </div>
  );
}
