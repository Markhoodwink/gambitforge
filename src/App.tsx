import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  BookOpen,
  Brain,
  ChevronDown,
  Crown,
  Database,
  Download,
  LogOut,
  Map as MapIcon,
  RefreshCw,
  ShieldCheck,
  Swords,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BlitzDrillView } from './components/BlitzDrillView';
import { ChessBoard } from './components/ChessBoard';
import { ConceptPanel, type BoardFeedback } from './components/ConceptPanel';
import { MasteryMapView } from './components/MasteryMapView';
import { SmartTrainingView } from './components/SmartTrainingView';
import { SparringView } from './components/SparringView';
import { MIDDLEGAME_PLANS } from './data/middlegamePlans';
import {
  QG_ALL_DECISION_IDS,
  QG_BRANCH_DECISION_IDS,
  QG_BRANCHES,
  QG_NODES,
  QG_ROOT_FEN,
  QG_ROOT_ID,
  QG_STATS_META,
} from './data/queensGambitRepertoire';
import { playMoveSound } from './engine/cognitiveEngine';
import { diagnoseUnexpectedMove } from './engine/moveDiagnostics';
import {
  evaluateWhiteMove,
  getLegalDests,
  normalizeFen,
} from './engine/openingGraph';
import {
  clearProfile,
  loadProfile,
  recordProfileActivity,
  saveProfile,
  setDailyGoal,
  setDailyNewLimit,
  setLinkedAccount,
  setMnemonicNote,
  unlockExtraNewToday,
  updateBlitzBest,
} from './engine/profileStore';
import {
  exportProgressJson,
  importProgressJson,
} from './engine/progressBackup';
import {
  clearProgress,
  getMasteryStats,
  loadProgress,
  recordExploreOutcome,
  saveProgress,
} from './engine/progressStore';
import {
  apiCheckMe,
  apiLogout,
  apiPullProfile,
  apiPullProgress,
  apiPushProfile,
  apiPushProgress,
  clearAuthSession,
  formatLastSyncedRussian,
  loadAuthSession,
  SyncApiError,
  type AuthSession,
  type SyncStatus,
} from './engine/syncClient';
import type {
  AppViewMode,
  ExternalPlatform,
  OpeningNode,
  ProgressMap,
  StudyMode,
  TrainingScope,
  UserProfile,
} from './types/opening';

const INITIAL_LAST_MOVE: [cg.Key, cg.Key] = ['c2', 'c4'];

function getCheckColor(fen: string): cg.Color | false {
  const chess = new Chess(fen);
  if (!chess.inCheck()) return false;
  return chess.turn() === 'w' ? 'white' : 'black';
}

function getPositionAtPly(
  moves: string[],
  plyCount: number
): { fen: string; nodeId: string; lastMove?: [cg.Key, cg.Key] } {
  const chess = new Chess();
  let lastMove: [cg.Key, cg.Key] | undefined;
  const limit = Math.min(plyCount, moves.length);
  for (let i = 0; i < limit; i += 1) {
    const move = chess.move(moves[i]);
    lastMove = [move.from as cg.Key, move.to as cg.Key];
  }
  const fen = chess.fen();
  return {
    fen,
    nodeId: normalizeFen(fen),
    lastMove,
  };
}

const BRANCH_DECISION_IDS = QG_BRANCH_DECISION_IDS;

function syncDotClasses(status: SyncStatus): string {
  if (status === 'synced') return 'bg-emerald-400';
  if (status === 'syncing') return 'bg-amber-400 animate-pulse';
  if (status === 'offline' || status === 'error') return 'bg-rose-400';
  return 'bg-slate-500';
}

function syncLabelRussian(status: SyncStatus): string {
  if (status === 'synced') return 'Синхронизировано';
  if (status === 'syncing') return 'Сохранение...';
  if (status === 'offline') return 'Офлайн';
  if (status === 'error') return 'Ошибка синхронизации';
  return 'Гость';
}

export function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>('train');
  const [trainSubTab, setTrainSubTab] = useState<'fsrs' | 'blitz'>('fsrs');
  const [muted, setMuted] = useState<boolean>(false);
  const [dataMenuOpen, setDataMenuOpen] = useState<boolean>(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);

  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    loadAuthSession()
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    loadAuthSession() ? 'syncing' : 'guest'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [targetedWeakIds, setTargetedWeakIds] = useState<string[] | null>(null);
  const [trainingScope, setTrainingScope] = useState<TrainingScope>({
    kind: 'all',
  });
  const [trainSessionKey, setTrainSessionKey] = useState<number>(0);

  const [activeBranchId, setActiveBranchId] = useState<string>(QG_BRANCHES[0].id);
  const [mode, setMode] = useState<StudyMode>('learn');
  const [boardFen, setBoardFen] = useState<string>(QG_ROOT_FEN);
  const [currentNodeId, setCurrentNodeId] = useState<string>(QG_ROOT_ID);
  const [lastMove, setLastMove] = useState<[cg.Key, cg.Key]>(INITIAL_LAST_MOVE);
  const [playedPlyCount, setPlayedPlyCount] = useState<number>(3);
  const [inspectedPly, setInspectedPly] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<BoardFeedback>({ kind: 'idle' });
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [exploreGoodAltAttempts, setExploreGoodAltAttempts] =
    useState<number>(0);
  const [isBusy, setIsBusy] = useState<boolean>(true);
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [refutationArrow, setRefutationArrow] = useState<DrawShape | null>(null);

  const rewindSnapshotRef = useRef<{
    fen: string;
    nodeId: string;
    lastMove: [cg.Key, cg.Key];
    plyCount: number;
  } | null>(null);

  const decisionShownAtRef = useRef<number>(0);
  const timersRef = useRef<number[]>([]);
  const mutedRef = useRef<boolean>(muted);
  const headerFileInputRef = useRef<HTMLInputElement | null>(null);
  const dataMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const exploreCheckTokenRef = useRef<number>(0);

  const progressRef = useRef<ProgressMap>(progress);
  const profileRef = useRef<UserProfile>(profile);
  const authSessionRef = useRef<AuthSession | null>(authSession);
  const pushDebounceTimerRef = useRef<number | null>(null);
  const profileDebounceTimerRef = useRef<number | null>(null);
  const pendingReplaceRef = useRef<boolean>(false);
  const lastPullMsRef = useRef<number>(0);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    authSessionRef.current = authSession;
  }, [authSession]);

  useEffect(() => {
    if (!dataMenuOpen && !accountMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dataMenuRef.current &&
        !dataMenuRef.current.contains(e.target as Node)
      ) {
        setDataMenuOpen(false);
      }
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [dataMenuOpen, accountMenuOpen]);

  const flushCloudPush = useCallback(
    async (explicitReplace?: boolean) => {
      const sess = authSessionRef.current;
      if (!sess) return;
      const replaceFlag = explicitReplace ?? pendingReplaceRef.current;
      pendingReplaceRef.current = false;
      setSyncStatus('syncing');

      try {
        const res = await apiPushProgress(
          sess.token,
          progressRef.current,
          replaceFlag
        );
        saveProgress(res.payload);
        setProgress(res.payload);
        setLastSyncedAt(res.updatedAt);
        setSyncStatus('synced');
      } catch (err) {
        if (err instanceof SyncApiError && err.status === 401) {
          clearAuthSession();
          setAuthSession(null);
          setSyncStatus('guest');
        } else if (err instanceof SyncApiError && err.isNetwork) {
          setSyncStatus('offline');
        } else {
          setSyncStatus('error');
        }
      }
    },
    []
  );

  const flushProfilePush = useCallback(async () => {
    const sess = authSessionRef.current;
    if (!sess) return;
    try {
      const syncedProfile = await apiPushProfile(sess.token, profileRef.current);
      profileRef.current = syncedProfile;
      setProfile(syncedProfile);
    } catch {
      // Non-fatal: localStorage retains latest profile state
    }
  }, []);

  const updateProgressWithSync = useCallback(
    (
      nextProgress: ProgressMap,
      options?: { replace?: boolean; immediate?: boolean }
    ) => {
      saveProgress(nextProgress);
      progressRef.current = nextProgress;
      setProgress(nextProgress);

      if (!authSessionRef.current) return;

      if (options?.replace) {
        pendingReplaceRef.current = true;
      }

      if (pushDebounceTimerRef.current !== null) {
        window.clearTimeout(pushDebounceTimerRef.current);
        pushDebounceTimerRef.current = null;
      }

      if (options?.immediate || options?.replace) {
        void flushCloudPush(Boolean(options?.replace));
        return;
      }

      setSyncStatus('syncing');
      pushDebounceTimerRef.current = window.setTimeout(() => {
        pushDebounceTimerRef.current = null;
        void flushCloudPush(false);
      }, 400);
    },
    [flushCloudPush]
  );

  const updateProfileWithSync = useCallback(
    (nextProfile: UserProfile, immediate = false) => {
      saveProfile(nextProfile);
      profileRef.current = nextProfile;
      setProfile(nextProfile);

      if (!authSessionRef.current) return;

      if (profileDebounceTimerRef.current !== null) {
        window.clearTimeout(profileDebounceTimerRef.current);
        profileDebounceTimerRef.current = null;
      }

      if (immediate) {
        void flushProfilePush();
        return;
      }

      profileDebounceTimerRef.current = window.setTimeout(() => {
        profileDebounceTimerRef.current = null;
        void flushProfilePush();
      }, 400);
    },
    [flushProfilePush]
  );

  const pullAndMergeCloud = useCallback(async () => {
    const sess = authSessionRef.current;
    if (!sess) return;
    setSyncStatus('syncing');
    lastPullMsRef.current = Date.now();

    try {
      const [{ mergedProgress, syncedAt }, mergedProfile] = await Promise.all([
        apiPullProgress(sess.token, progressRef.current),
        apiPullProfile(sess.token, profileRef.current),
      ]);
      progressRef.current = mergedProgress;
      setProgress(mergedProgress);
      profileRef.current = mergedProfile;
      setProfile(mergedProfile);
      setLastSyncedAt(syncedAt);
      setSyncStatus('synced');
    } catch (err) {
      if (err instanceof SyncApiError && err.status === 401) {
        clearAuthSession();
        setAuthSession(null);
        setSyncStatus('guest');
      } else {
        setSyncStatus('offline');
      }
    }
  }, []);

  useEffect(() => {
    const sess = loadAuthSession();
    if (!sess) return;

    let cancelled = false;
    void (async () => {
      const check = await apiCheckMe(sess.token);
      if (cancelled) return;
      if (check.status === 'unauthorized') {
        clearAuthSession();
        setAuthSession(null);
        setSyncStatus('guest');
        return;
      }
      if (check.status === 'offline') {
        setSyncStatus('offline');
        return;
      }
      await pullAndMergeCloud();
    })();

    return () => {
      cancelled = true;
    };
  }, [pullAndMergeCloud]);

  useEffect(() => {
    const maybePull = () => {
      if (!authSessionRef.current) return;
      if (Date.now() - lastPullMsRef.current < 15000) return;
      void pullAndMergeCloud();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        maybePull();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', maybePull);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', maybePull);
    };
  }, [pullAndMergeCloud]);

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

  const activeBranch = useMemo(
    () => QG_BRANCHES.find((b) => b.id === activeBranchId) ?? QG_BRANCHES[0],
    [activeBranchId]
  );

  const scheduleBranchReply = useCallback(
    (branchId: string) => {
      const branch =
        QG_BRANCHES.find((b) => b.id === branchId) ?? QG_BRANCHES[0];
      const rootNode = QG_NODES[QG_ROOT_ID];
      const reply = rootNode.opponentReplies?.find(
        (r) => r.san === branch.rootReplySan
      );
      if (!reply) return;

      schedule(() => {
        const chess = new Chess(QG_ROOT_FEN);
        const move = chess.move(reply.san);
        setBoardFen(chess.fen());
        setCurrentNodeId(reply.nextNodeId);
        setLastMove([move.from as cg.Key, move.to as cg.Key]);
        setPlayedPlyCount(4);
        setIsBusy(false);
        decisionShownAtRef.current = Date.now();
      }, 320);
    },
    [schedule]
  );

  const startBranchLine = useCallback(
    (branchId: string) => {
      clearTimers();
      exploreCheckTokenRef.current += 1;
      const branch =
        QG_BRANCHES.find((b) => b.id === branchId) ?? QG_BRANCHES[0];

      setActiveBranchId(branch.id);
      setBoardFen(QG_ROOT_FEN);
      setCurrentNodeId(QG_ROOT_ID);
      setLastMove(INITIAL_LAST_MOVE);
      setPlayedPlyCount(3);
      setInspectedPly(null);
      setFeedback({ kind: 'idle' });
      setHintLevel(0);
      setExploreGoodAltAttempts(0);
      setRefutationArrow(null);
      rewindSnapshotRef.current = null;
      setIsBusy(true);

      scheduleBranchReply(branch.id);
    },
    [clearTimers, scheduleBranchReply]
  );

  useEffect(() => {
    scheduleBranchReply(QG_BRANCHES[0].id);
    return () => clearTimers();
  }, [scheduleBranchReply, clearTimers]);

  const handleJumpToBranchPly = useCallback(
    (branchId: string, plyCount: number) => {
      clearTimers();
      exploreCheckTokenRef.current += 1;
      const branch =
        QG_BRANCHES.find((b) => b.id === branchId) ?? QG_BRANCHES[0];
      const pos = getPositionAtPly(branch.canonicalMoves, plyCount);

      setActiveBranchId(branch.id);
      setBoardFen(pos.fen);
      setCurrentNodeId(pos.nodeId);
      setLastMove(pos.lastMove ?? INITIAL_LAST_MOVE);
      setPlayedPlyCount(plyCount);
      setInspectedPly(null);
      setFeedback({ kind: 'idle' });
      setHintLevel(0);
      setExploreGoodAltAttempts(0);
      setRefutationArrow(null);
      rewindSnapshotRef.current = null;
      setIsBusy(false);
      decisionShownAtRef.current = Date.now();
      setViewMode('explore');
    },
    [clearTimers]
  );

  const handleStartWeakSpotDrill = useCallback((weakIds: string[]) => {
    setTargetedWeakIds(weakIds);
    setTrainSubTab('fsrs');
    setTrainSessionKey((k) => k + 1);
    setViewMode('train');
  }, []);

  const inspectedPosition = useMemo(() => {
    if (inspectedPly === null) return null;
    return getPositionAtPly(activeBranch.canonicalMoves, inspectedPly);
  }, [inspectedPly, activeBranch.canonicalMoves]);

  const displayedFen = inspectedPosition?.fen ?? boardFen;
  const displayedNodeId = inspectedPosition?.nodeId ?? currentNodeId;
  const displayedLastMove = inspectedPosition?.lastMove ?? lastMove;

  const currentNode: OpeningNode =
    QG_NODES[displayedNodeId] ?? QG_NODES[QG_ROOT_ID];

  const isLineComplete =
    playedPlyCount >= activeBranch.canonicalMoves.length &&
    !QG_NODES[currentNodeId]?.expectedMove &&
    (!QG_NODES[currentNodeId]?.opponentReplies ||
      QG_NODES[currentNodeId]?.opponentReplies?.length === 0);

  const activeMiddlegamePlan = MIDDLEGAME_PLANS[activeBranch.id] ?? null;

  const dests = useMemo(() => {
    if (
      inspectedPly !== null ||
      isBusy ||
      isLineComplete ||
      feedback.kind === 'refutation' ||
      feedback.kind === 'correct' ||
      feedback.kind === 'checking'
    ) {
      return new Map<cg.Key, cg.Key[]>();
    }
    const chess = new Chess(boardFen);
    if (chess.turn() !== 'w') {
      return new Map<cg.Key, cg.Key[]>();
    }
    return getLegalDests(boardFen);
  }, [inspectedPly, boardFen, isBusy, isLineComplete, feedback.kind]);

  const turnColor: cg.Color = useMemo(() => {
    return new Chess(displayedFen).turn() === 'w' ? 'white' : 'black';
  }, [displayedFen]);

  const checkColor = useMemo(() => getCheckColor(displayedFen), [displayedFen]);

  const autoShapes = useMemo<DrawShape[]>(() => {
    if (inspectedPly === null && feedback.kind === 'refutation' && refutationArrow) {
      return [refutationArrow];
    }

    const shapes: DrawShape[] = [];
    if (isLineComplete && inspectedPly === null && activeMiddlegamePlan) {
      for (const a of activeMiddlegamePlan.planArrows) {
        shapes.push({
          orig: a.orig as cg.Key,
          dest: a.dest as cg.Key,
          brush: a.brush,
        });
      }
      for (const h of activeMiddlegamePlan.planHighlights) {
        shapes.push({ orig: h.square as cg.Key, brush: h.brush });
      }
      return shapes;
    }

    const showNodeVisuals =
      mode === 'learn' ||
      feedback.kind === 'correct' ||
      isLineComplete ||
      hintLevel === 2 ||
      (inspectedPly !== null && inspectedPly < playedPlyCount);

    if (showNodeVisuals) {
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
      inspectedPly === null &&
      mode === 'test' &&
      feedback.kind !== 'correct' &&
      currentNode.expectedMove
    ) {
      const orig = currentNode.expectedMove.uci.slice(0, 2) as cg.Key;
      const dest = currentNode.expectedMove.uci.slice(2, 4) as cg.Key;
      if (hintLevel === 1 || exploreGoodAltAttempts >= 2) {
        shapes.push({ orig, brush: 'yellow' });
      }
      if (hintLevel === 2) {
        shapes.push({ orig, dest, brush: 'green' });
      }
    }

    return shapes;
  }, [
    inspectedPly,
    playedPlyCount,
    feedback.kind,
    refutationArrow,
    mode,
    isLineComplete,
    activeMiddlegamePlan,
    hintLevel,
    exploreGoodAltAttempts,
    currentNode,
  ]);

  const handleMove = useCallback(
    (orig: cg.Key, dest: cg.Key) => {
      if (
        inspectedPly !== null ||
        isBusy ||
        feedback.kind === 'refutation' ||
        feedback.kind === 'checking'
      ) {
        return;
      }
      const node = QG_NODES[currentNodeId];
      if (!node || node.turn !== 'w' || !node.expectedMove) return;

      const evaluation = evaluateWhiteMove(node, boardFen, orig, dest);
      if (evaluation.kind === 'illegal') return;

      // Step A: Matches expectedMove
      if (evaluation.kind === 'expected') {
        const latencyMs = Math.max(0, Date.now() - decisionShownAtRef.current);
        const nextProg = recordExploreOutcome(
          progressRef.current,
          node.id,
          'success',
          latencyMs
        );
        updateProgressWithSync(nextProg);
        updateProfileWithSync(
          recordProfileActivity(profileRef.current, { reviews: 1, correct: 1 })
        );

        const newPlyCount = playedPlyCount + 1;
        setBoardFen(evaluation.nextFen);
        setLastMove(evaluation.lastMove);
        setPlayedPlyCount(newPlyCount);
        setFeedback({ kind: 'correct', san: evaluation.san });
        setHintLevel(0);
        setExploreGoodAltAttempts(0);
        playMoveSound('success', mutedRef.current);

        const nextNode = evaluation.nextNodeId
          ? QG_NODES[evaluation.nextNodeId]
          : undefined;

        if (!nextNode) return;

        if (nextNode.turn === 'b' && nextNode.opponentReplies?.length) {
          const targetSan = activeBranch.canonicalMoves[newPlyCount];
          const reply =
            nextNode.opponentReplies.find((r) => r.san === targetSan) ??
            nextNode.opponentReplies[0];

          setIsBusy(true);
          setCurrentNodeId(nextNode.id);

          schedule(() => {
            const chess = new Chess(evaluation.nextFen);
            const replyMove = chess.move(reply.san);
            const afterReplyFen = chess.fen();
            const replyLastMove: [cg.Key, cg.Key] = [
              replyMove.from as cg.Key,
              replyMove.to as cg.Key,
            ];

            setBoardFen(afterReplyFen);
            setCurrentNodeId(reply.nextNodeId);
            setLastMove(replyLastMove);
            setPlayedPlyCount((c) => c + 1);
            setFeedback({ kind: 'idle' });
            setIsBusy(false);
            playMoveSound('move', mutedRef.current);
            decisionShownAtRef.current = Date.now();
          }, 460);
        } else {
          setCurrentNodeId(nextNode.id);
        }
        return;
      }

      // Step B: Curated commonMistake
      if (evaluation.kind === 'mistake') {
        const latencyMs = Math.max(0, Date.now() - decisionShownAtRef.current);
        const nextProg = recordExploreOutcome(
          progressRef.current,
          node.id,
          'mistake',
          latencyMs
        );
        updateProgressWithSync(nextProg);

        rewindSnapshotRef.current = {
          fen: boardFen,
          nodeId: currentNodeId,
          lastMove,
          plyCount: playedPlyCount,
        };

        setIsBusy(true);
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
          setFeedback({
            kind: 'refutation',
            playedSan: evaluation.san,
            refutationSan: evaluation.refutationSan,
            reason: evaluation.reason,
          });
          playMoveSound('error', mutedRef.current);
          setIsBusy(false);
        }, 400);
        return;
      }

      // Step B2: Curated bookAlternative (0ms, zero penalty, goal-guided escalation)
      if (evaluation.kind === 'book_alternative') {
        const preFen = boardFen;
        const preLastMove = lastMove;
        const nextAttempts = exploreGoodAltAttempts + 1;
        setExploreGoodAltAttempts(nextAttempts);
        setIsBusy(true);
        setBoardFen(evaluation.afterMoveFen);
        setLastMove([orig, dest]);
        setFeedback({
          kind: 'good_alt',
          playedSan: evaluation.san,
          attemptCount: nextAttempts,
          note: evaluation.note,
        });
        schedule(() => {
          setBoardFen(preFen);
          setLastMove(preLastMove);
          setIsBusy(false);
        }, 420);
        return;
      }

      // Step C: Live Stockfish Diagnostics
      const token = ++exploreCheckTokenRef.current;
      const preFen = boardFen;
      const preLastMove = lastMove;
      const preNodeId = currentNodeId;
      const prePlyCount = playedPlyCount;

      setIsBusy(true);
      setBoardFen(evaluation.afterMoveFen);
      setLastMove([orig, dest]);
      setFeedback({ kind: 'checking', playedSan: evaluation.san });

      void diagnoseUnexpectedMove(
        preFen,
        evaluation.afterMoveFen,
        node.expectedMove?.san
      ).then((diag) => {
        if (exploreCheckTokenRef.current !== token) return;

        if (diag.kind === 'alternative') {
          const nextAttempts = exploreGoodAltAttempts + 1;
          setExploreGoodAltAttempts(nextAttempts);
          setFeedback({
            kind: 'good_alt',
            playedSan: evaluation.san,
            attemptCount: nextAttempts,
          });
          schedule(() => {
            if (exploreCheckTokenRef.current !== token) return;
            setBoardFen(preFen);
            setLastMove(preLastMove);
            setIsBusy(false);
          }, 420);
          return;
        }

        // Real blunder -> record FSRS mistake + animate live Stockfish refutation
        const latencyMs = Math.max(0, Date.now() - decisionShownAtRef.current);
        const nextProg = recordExploreOutcome(
          progressRef.current,
          node.id,
          'mistake',
          latencyMs
        );
        updateProgressWithSync(nextProg);

        rewindSnapshotRef.current = {
          fen: preFen,
          nodeId: preNodeId,
          lastMove: preLastMove,
          plyCount: prePlyCount,
        };

        const dropText = (diag.evalDropCp / 100).toFixed(1);
        const refSan = diag.refutationSan ?? 'ответ движка';

        schedule(() => {
          if (exploreCheckTokenRef.current !== token) return;
          if (diag.afterRefutationFen && diag.refutationOrig && diag.refutationDest) {
            setBoardFen(diag.afterRefutationFen);
            setLastMove([diag.refutationOrig, diag.refutationDest]);
            setRefutationArrow({
              orig: diag.refutationOrig,
              dest: diag.refutationDest,
              brush: 'red',
            });
          }
          playMoveSound('error', mutedRef.current);
          setFeedback({
            kind: 'refutation',
            playedSan: evaluation.san,
            refutationSan: refSan,
            reason: `Опровержение движка: ${refSan} · Оценка упала на -${dropText}`,
          });
          setIsBusy(false);
        }, 350);
      });
    },
    [
      inspectedPly,
      isBusy,
      feedback.kind,
      currentNodeId,
      boardFen,
      lastMove,
      playedPlyCount,
      activeBranch.canonicalMoves,
      exploreGoodAltAttempts,
      schedule,
      updateProgressWithSync,
      updateProfileWithSync,
    ]
  );

  const handleTryAgain = useCallback(() => {
    const snap = rewindSnapshotRef.current;
    if (!snap) return;
    clearTimers();
    exploreCheckTokenRef.current += 1;
    setBoardFen(snap.fen);
    setCurrentNodeId(snap.nodeId);
    setLastMove(snap.lastMove);
    setPlayedPlyCount(snap.plyCount);
    setFeedback({ kind: 'idle' });
    setRefutationArrow(null);
    setHintLevel(0);
    setExploreGoodAltAttempts(0);
    setIsBusy(false);
    rewindSnapshotRef.current = null;
    decisionShownAtRef.current = Date.now();
  }, [clearTimers]);

  const handleHint = useCallback(() => {
    setHintLevel((prev) => (prev < 2 ? ((prev + 1) as 0 | 1 | 2) : 2));
  }, []);

  const handleToggleMode = useCallback((nextMode: StudyMode) => {
    setMode(nextMode);
    setHintLevel(0);
  }, []);

  const masteryStats = useMemo(
    () => getMasteryStats(progress, QG_ALL_DECISION_IDS),
    [progress]
  );

  const masteryPct =
    masteryStats.total > 0
      ? Math.round((masteryStats.learnedCount / masteryStats.total) * 100)
      : 0;

  const handleClearProgress = useCallback(() => {
    const empty = clearProgress();
    updateProgressWithSync(empty, { replace: true, immediate: true });
    setTrainSessionKey((k) => k + 1);
    setDataMenuOpen(false);
  }, [updateProgressWithSync]);

  const handleHeaderExport = useCallback(() => {
    const json = exportProgressJson(progress);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gambitforge-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDataMenuOpen(false);
  }, [progress]);

  const handleHeaderImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = importProgressJson(text);
    if (res.ok) {
      updateProgressWithSync(res.progress, { immediate: true });
      setTrainSessionKey((k) => k + 1);
    }
    setDataMenuOpen(false);
  };

  const handleAuthenticated = useCallback(
    (res: {
      session: AuthSession;
      mergedProgress: ProgressMap;
      syncedAt: string;
    }) => {
      setAuthSession(res.session);
      progressRef.current = res.mergedProgress;
      setProgress(res.mergedProgress);
      setLastSyncedAt(res.syncedAt);
      setSyncStatus('synced');
      lastPullMsRef.current = Date.now();
      setTrainSessionKey((k) => k + 1);

      void apiPullProfile(res.session.token, profileRef.current).then(
        (mergedProf) => {
          profileRef.current = mergedProf;
          setProfile(mergedProf);
        }
      );
    },
    []
  );

  const handleLogout = useCallback(async () => {
    const sess = authSessionRef.current;
    if (pushDebounceTimerRef.current !== null) {
      window.clearTimeout(pushDebounceTimerRef.current);
      pushDebounceTimerRef.current = null;
    }
    if (profileDebounceTimerRef.current !== null) {
      window.clearTimeout(profileDebounceTimerRef.current);
      profileDebounceTimerRef.current = null;
    }
    if (sess) {
      await Promise.all([flushCloudPush(), flushProfilePush()]);
      await apiLogout(sess.token);
    }
    const cleared = clearProgress();
    const clearedProf = clearProfile();
    progressRef.current = cleared;
    profileRef.current = clearedProf;
    setProgress(cleared);
    setProfile(clearedProf);
    setAuthSession(null);
    setSyncStatus('guest');
    setLastSyncedAt(null);
    setAccountMenuOpen(false);
    setTrainSessionKey((k) => k + 1);
  }, [flushCloudPush, flushProfilePush]);

  const handleSaveNote = useCallback(
    (nodeId: string, text: string) => {
      updateProfileWithSync(setMnemonicNote(profileRef.current, nodeId, text));
    },
    [updateProfileWithSync]
  );

  const handleRecordTrainingActivity = useCallback(
    (delta: { reviews?: number; correct?: number; newLearned?: number }) => {
      updateProfileWithSync(recordProfileActivity(profileRef.current, delta));
    },
    [updateProfileWithSync]
  );

  const handleSetDailyNewLimit = useCallback(
    (limit: number) => {
      updateProfileWithSync(setDailyNewLimit(profileRef.current, limit));
    },
    [updateProfileWithSync]
  );

  const handleUnlockExtraNew = useCallback(
    (amount: number) => {
      updateProfileWithSync(
        unlockExtraNewToday(profileRef.current, amount),
        true
      );
    },
    [updateProfileWithSync]
  );

  const handleTrainBranch = useCallback((branchId: string) => {
    setTargetedWeakIds(null);
    setTrainingScope({ kind: 'branch', branchId });
    setViewMode('train');
    setTrainSubTab('fsrs');
    setTrainSessionKey((k) => k + 1);
  }, []);

  const handleUpdateBlitzBest = useCallback(
    (score: number) => {
      updateProfileWithSync(updateBlitzBest(profileRef.current, score), true);
    },
    [updateProfileWithSync]
  );

  const handleRecordBlitzRun = useCallback(
    (stats: { reviews: number; correct: number }) => {
      updateProfileWithSync(
        recordProfileActivity(profileRef.current, {
          reviews: stats.reviews,
          correct: stats.correct,
          blitzRuns: 1,
        }),
        true
      );
    },
    [updateProfileWithSync]
  );

  const handleRecordSparringGame = useCallback(() => {
    updateProfileWithSync(
      recordProfileActivity(profileRef.current, { sparringGames: 1 })
    );
  }, [updateProfileWithSync]);

  const handleSaveLinkedAccount = useCallback(
    (platform: ExternalPlatform, username: string) => {
      updateProfileWithSync(
        setLinkedAccount(profileRef.current, platform, username)
      );
    },
    [updateProfileWithSync]
  );

  const handleChangeDailyGoal = useCallback(
    (goal: number) => {
      updateProfileWithSync(setDailyGoal(profileRef.current, goal));
    },
    [updateProfileWithSync]
  );

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      {/* Верхняя адаптивная шапка */}
      <header className="border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/35">
                <Crown className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight text-slate-100 sm:text-lg">
                    GambitForge
                  </h1>
                  <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-300 uppercase">
                    10 ходов
                  </span>
                </div>
                <p className="truncate text-xs text-slate-400">
                  Ферзевый гамбит (1. d4 d5 2. c4) · Пул 1500–2000
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
            <nav
              aria-label="Основные разделы"
              className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-1"
            >
              <button
                type="button"
                onClick={() => setViewMode('train')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'train'
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Brain className="h-3.5 w-3.5" />
                <span>Тренировка</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('explore')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'explore'
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Ветки</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('sparring')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'sparring'
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Swords className="h-3.5 w-3.5" />
                <span>Спарринг</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === 'map'
                    ? 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>Карта</span>
              </button>
            </nav>

            <div className="flex items-center gap-2">
              <div className="flex flex-col gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    <strong className="font-semibold text-slate-100">
                      {masteryStats.learnedCount}
                    </strong>
                    /{masteryStats.total}
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${masteryPct}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                title={muted ? 'Включить звук' : 'Выключить звук'}
                className="inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900/80 p-2 text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>

              <div ref={dataMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setDataMenuOpen((o) => !o);
                    setAccountMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-slate-100"
                >
                  <Database className="h-3.5 w-3.5 text-slate-400" />
                  <span className="hidden sm:inline">Данные</span>
                  <ChevronDown className="h-3 w-3 text-slate-500" />
                </button>

                {dataMenuOpen && (
                  <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-xl border border-slate-800 bg-slate-950 p-1.5 shadow-2xl shadow-black/60">
                    <button
                      type="button"
                      onClick={handleHeaderExport}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800/80"
                    >
                      <Download className="h-3.5 w-3.5 text-amber-400" />
                      Экспорт JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => headerFileInputRef.current?.click()}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800/80"
                    >
                      <Upload className="h-3.5 w-3.5 text-emerald-400" />
                      Импорт JSON
                    </button>
                    {Object.keys(progress).length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearProgress}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-slate-800/80 px-3 py-2 pt-2.5 text-left text-xs text-rose-300 transition hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Сбросить прогресс
                      </button>
                    )}
                  </div>
                )}
                <input
                  ref={headerFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleHeaderImport}
                  className="hidden"
                />
              </div>

              {!authSession ? (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                >
                  <User className="h-3.5 w-3.5" />
                  <span>Войти</span>
                </button>
              ) : (
                <div ref={accountMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen((o) => !o);
                      setDataMenuOpen(false);
                    }}
                    title={syncLabelRussian(syncStatus)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600"
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${syncDotClasses(
                        syncStatus
                      )}`}
                    />
                    <span className="max-w-[96px] truncate font-mono">
                      @{authSession.username}
                    </span>
                    <ChevronDown className="h-3 w-3 text-slate-500" />
                  </button>

                  {accountMenuOpen && (
                    <div className="absolute right-0 z-30 mt-1.5 w-60 rounded-xl border border-slate-800 bg-slate-950 p-2 shadow-2xl shadow-black/60">
                      <div className="rounded-lg bg-slate-900/70 px-3 py-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                          <span
                            className={`h-2 w-2 rounded-full ${syncDotClasses(
                              syncStatus
                            )}`}
                          />
                          <span>{syncLabelRussian(syncStatus)}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          {formatLastSyncedRussian(lastSyncedAt)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          void pullAndMergeCloud();
                        }}
                        className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800/80"
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-sky-400" />
                        Синхронизировать сейчас
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-slate-800/80 px-3 py-2 pt-2.5 text-left text-xs text-rose-300 transition hover:bg-rose-950/40"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Выйти из аккаунта
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Рабочая область */}
      <main className="mx-auto max-w-7xl px-4 py-5 sm:py-6 lg:py-8">
        {viewMode === 'train' ? (
          <div className="flex flex-col gap-5">
            {/* Подвкладки внутри «Тренировка» */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800/90 bg-slate-900/75 p-1.5 sm:w-fit">
              <button
                type="button"
                onClick={() => setTrainSubTab('fsrs')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  trainSubTab === 'fsrs'
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Brain className="h-3.5 w-3.5" />
                Умная FSRS
              </button>
              <button
                type="button"
                onClick={() => setTrainSubTab('blitz')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  trainSubTab === 'blitz'
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                Блиц-интуиция (60с)
              </button>
            </div>

            {trainSubTab === 'fsrs' ? (
              <SmartTrainingView
                key={trainSessionKey}
                progress={progress}
                onProgressChange={(next) => updateProgressWithSync(next)}
                profile={profile}
                onSaveNote={handleSaveNote}
                onRecordActivity={handleRecordTrainingActivity}
                onSetDailyNewLimit={handleSetDailyNewLimit}
                onUnlockExtraNew={handleUnlockExtraNew}
                onSwitchToSparring={() => setViewMode('sparring')}
                onSwitchToBlitz={() => setTrainSubTab('blitz')}
                trainingScope={trainingScope}
                onChangeTrainingScope={setTrainingScope}
                muted={muted}
                targetedWeakIds={targetedWeakIds}
                onClearTargetedWeak={() => setTargetedWeakIds(null)}
              />
            ) : (
              <BlitzDrillView
                progress={progress}
                onProgressChange={(next) => updateProgressWithSync(next)}
                profile={profile}
                onUpdateBlitzBest={handleUpdateBlitzBest}
                onRecordBlitzRun={handleRecordBlitzRun}
                muted={muted}
              />
            )}
          </div>
        ) : viewMode === 'sparring' ? (
          <SparringView
            progress={progress}
            onProgressChange={(next) => updateProgressWithSync(next)}
            onGameReviewed={handleRecordSparringGame}
            muted={muted}
          />
        ) : viewMode === 'map' ? (
          <MasteryMapView
            progress={progress}
            onProgressChange={(next) => updateProgressWithSync(next)}
            profile={profile}
            onSaveLinkedAccount={handleSaveLinkedAccount}
            onChangeDailyGoal={handleChangeDailyGoal}
            onJumpToBranchPly={handleJumpToBranchPly}
            onStartWeakSpotDrill={handleStartWeakSpotDrill}
          />
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,540px)_1fr] lg:gap-8">
            <div className="mx-auto w-full max-w-[540px]">
              <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-2.5 shadow-2xl shadow-black/40 sm:p-3">
                <ChessBoard
                  fen={displayedFen}
                  orientation="white"
                  turnColor={turnColor}
                  movableColor={dests.size > 0 ? 'white' : undefined}
                  dests={dests}
                  lastMove={displayedLastMove}
                  check={checkColor}
                  autoShapes={autoShapes}
                  onMove={handleMove}
                />

                <div className="mt-2.5 flex items-center justify-between px-1 text-xs text-slate-400">
                  <span>
                    Играете за <strong className="text-slate-200">белых</strong>
                    {inspectedPly !== null && (
                      <span className="ml-2 text-sky-300">
                        (Просмотр полухода {inspectedPly})
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {activeBranch.eco} · {mode === 'learn' ? 'Обучение' : 'Тест'}
                  </span>
                </div>
              </div>
            </div>

            <ConceptPanel
              branches={QG_BRANCHES}
              activeBranch={activeBranch}
              onSelectBranch={startBranchLine}
              mode={mode}
              onToggleMode={handleToggleMode}
              currentNode={currentNode}
              playedPlyCount={playedPlyCount}
              inspectedPly={inspectedPly}
              onInspectPly={setInspectedPly}
              feedback={feedback}
              hintLevel={hintLevel}
              isBusy={isBusy}
              isLineComplete={isLineComplete}
              progress={progress}
              profile={profile}
              onSaveNote={handleSaveNote}
              middlegamePlan={activeMiddlegamePlan}
              branchDecisionIds={BRANCH_DECISION_IDS}
              statsSource={QG_STATS_META.source}
              onHint={handleHint}
              onResetLine={() => startBranchLine(activeBranch.id)}
              onTryAgain={handleTryAgain}
              onTrainBranch={handleTrainBranch}
            />
          </div>
        )}
      </main>

      <AuthModal
        open={authModalOpen}
        localProgress={progress}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}

export default App;
