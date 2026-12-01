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
  Smartphone,
  Swords,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BlitzDrillView } from './components/BlitzDrillView';
import { ChessBoard } from './components/ChessBoard';
import { ConceptPanel, type BoardFeedback } from './components/ConceptPanel';
import { DesktopSidebar } from './components/DesktopSidebar';
import { MasteryMapView } from './components/MasteryMapView';
import { SmartTrainingView } from './components/SmartTrainingView';
import { SparringView } from './components/SparringView';
import { WhatsNewModal } from './components/WhatsNewModal';
import {
  APP_CHANGELOG,
  APP_VERSION,
  APP_VERSION_SHORT,
  loadSeenAppVersion,
  saveSeenAppVersion,
} from './data/appChangelog';
import {
  OPENINGS_REGISTRY,
  OPENING_FAMILIES,
  getAllBranchDecisionIds,
  getAllDecisionIds,
  getBranchById,
  getDeckForBranch,
  getDecksInFamily,
  getEnabledOpenings,
  getFamilyForDeck,
  getMiddlegamePlan,
  getNodeInDeck,
  getOpeningFamilyById,
} from './data/openingsRegistry';
import {
  BOARD_THEMES,
  PIECE_THEMES,
  SITE_THEMES,
  loadBoardTheme,
  loadPieceTheme,
  loadSiteTheme,
  saveBoardTheme,
  savePieceTheme,
  saveSiteTheme,
  syncThemeColorMeta,
  type BoardTheme,
  type PieceThemeId,
  type SiteTheme,
} from './engine/themeStore';
import { usePwaInstall } from './engine/pwaInstall';
import { safeCreateChess } from './engine/chessUtils';
import { playMoveSound } from './engine/cognitiveEngine';
import { diagnoseUnexpectedMove } from './engine/moveDiagnostics';
import {
  evaluatePlayerMove,
  getLegalDests,
  normalizeFen,
} from './engine/openingGraph';
import {
  clearProfile,
  loadProfile,
  recordPlanQuizAnswer,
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
import { clearActiveSessionSnapshot } from './engine/sessionPersistence';
import { getScheduleSummary } from './engine/sessionQueue';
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
  AnalyticsSection,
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

const DEFAULT_DECK = OPENINGS_REGISTRY[0];
const BRANCH_DECISION_IDS = getAllBranchDecisionIds();

function syncDotClasses(status: SyncStatus): string {
  if (status === 'synced') return 'bg-[var(--success)]';
  if (status === 'syncing') return 'bg-[var(--warning)] animate-pulse';
  if (status === 'offline' || status === 'error') return 'bg-[var(--danger)]';
  return 'bg-[var(--text-muted)]/50';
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
  const [analyticsSection, setAnalyticsSection] =
    useState<AnalyticsSection>('review');
  const [trainSubTab, setTrainSubTab] = useState<'fsrs' | 'blitz'>('fsrs');
  const [muted, setMuted] = useState<boolean>(false);
  const [siteTheme, setSiteTheme] = useState<SiteTheme>(() => loadSiteTheme());
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(() => loadBoardTheme());
  const [pieceTheme, setPieceTheme] = useState<PieceThemeId>(() =>
    loadPieceTheme()
  );
  const [branchSheetOpen, setBranchSheetOpen] = useState<boolean>(false);
  const [dataMenuOpen, setDataMenuOpen] = useState<boolean>(false);
  const [installHintOpen, setInstallHintOpen] = useState<boolean>(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState<boolean>(false);
  const [seenVersion, setSeenVersion] = useState<string | null>(() =>
    loadSeenAppVersion()
  );
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(false);
  const pwaInstall = usePwaInstall();

  const hasUnseenUpdate = seenVersion !== APP_VERSION;
  const openWhatsNew = useCallback(() => {
    setWhatsNewOpen(true);
    setSeenVersion(APP_VERSION);
    setBannerDismissed(true);
    saveSeenAppVersion(APP_VERSION);
  }, []);
  const dismissUpdateBanner = useCallback(() => {
    setSeenVersion(APP_VERSION);
    setBannerDismissed(true);
    saveSeenAppVersion(APP_VERSION);
  }, []);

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

  const [activeBranchId, setActiveBranchId] = useState<string>(
    DEFAULT_DECK.branches[0].id
  );
  const [mode, setMode] = useState<StudyMode>('learn');
  const [boardFen, setBoardFen] = useState<string>(DEFAULT_DECK.rootFen);
  const [currentNodeId, setCurrentNodeId] = useState<string>(DEFAULT_DECK.rootId);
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
  const lastDeckByFamilyRef = useRef<Record<string, string>>({});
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
    document.documentElement.dataset.siteTheme = siteTheme;
    saveSiteTheme(siteTheme);
    syncThemeColorMeta(siteTheme);
  }, [siteTheme]);

  useEffect(() => {
    document.documentElement.dataset.boardTheme = boardTheme;
    saveBoardTheme(boardTheme);
  }, [boardTheme]);

  useEffect(() => {
    document.documentElement.dataset.pieceTheme = pieceTheme;
    savePieceTheme(pieceTheme);
  }, [pieceTheme]);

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
    () => getBranchById(activeBranchId) ?? DEFAULT_DECK.branches[0],
    [activeBranchId]
  );
  const activeDeck = useMemo(
    () => getDeckForBranch(activeBranch.id) ?? DEFAULT_DECK,
    [activeBranch.id]
  );

  const activeFamily = useMemo(
    () => getFamilyForDeck(activeDeck.id) ?? OPENING_FAMILIES[0],
    [activeDeck.id]
  );

  const activeFamilyDecks = useMemo(
    () => getDecksInFamily(activeFamily.id),
    [activeFamily.id]
  );

  useEffect(() => {
    lastDeckByFamilyRef.current[activeDeck.familyId] = activeDeck.id;
  }, [activeDeck.familyId, activeDeck.id]);

  const scheduleBranchReply = useCallback(
    (branchId: string) => {
      const branch = getBranchById(branchId) ?? DEFAULT_DECK.branches[0];
      const deck = getDeckForBranch(branch.id) ?? DEFAULT_DECK;
      const rootNode = getNodeInDeck(deck, deck.rootId);
      const reply = rootNode?.opponentReplies?.find(
        (r) => r.san === branch.rootReplySan
      );
      const autoReplySan =
        reply?.san ??
        (deck.playerColor === 'black' &&
        rootNode?.turn === 'w' &&
        branch.canonicalMoves.length > deck.rootMovesSan.length
          ? branch.canonicalMoves[deck.rootMovesSan.length]
          : undefined);

      if (!autoReplySan) {
        schedule(() => {
          setIsBusy(false);
          decisionShownAtRef.current = Date.now();
        }, 0);
        return;
      }

      schedule(() => {
        const chess = new Chess(deck.rootFen);
        const move = chess.move(autoReplySan);
        const nextId = reply?.nextNodeId ?? normalizeFen(chess.fen());
        setBoardFen(chess.fen());
        setCurrentNodeId(nextId);
        setLastMove([move.from as cg.Key, move.to as cg.Key]);
        setPlayedPlyCount(deck.rootMovesSan.length + 1);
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
      const branch = getBranchById(branchId) ?? DEFAULT_DECK.branches[0];
      const deck = getDeckForBranch(branch.id) ?? DEFAULT_DECK;
      const rootLastMove =
        deck.rootMovesSan.length > 0
          ? getPositionAtPly(deck.rootMovesSan, deck.rootMovesSan.length).lastMove
          : undefined;

      setActiveBranchId(branch.id);
      setBoardFen(deck.rootFen);
      setCurrentNodeId(deck.rootId);
      setLastMove(rootLastMove ?? INITIAL_LAST_MOVE);
      setPlayedPlyCount(deck.rootMovesSan.length);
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
    scheduleBranchReply(DEFAULT_DECK.branches[0].id);
    return () => clearTimers();
  }, [scheduleBranchReply, clearTimers]);

  const handleJumpToBranchPly = useCallback(
    (branchId: string, plyCount: number) => {
      clearTimers();
      exploreCheckTokenRef.current += 1;
      const branch = getBranchById(branchId) ?? DEFAULT_DECK.branches[0];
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
    getNodeInDeck(activeDeck, displayedNodeId) ??
    getNodeInDeck(activeDeck, activeDeck.rootId)!;

  const currentTreeNode = getNodeInDeck(activeDeck, currentNodeId);
  const isLineComplete =
    playedPlyCount >= activeBranch.canonicalMoves.length &&
    !currentTreeNode?.expectedMove &&
    (!currentTreeNode?.opponentReplies ||
      currentTreeNode?.opponentReplies?.length === 0);

  const activeMiddlegamePlan = getMiddlegamePlan(activeBranch.id) ?? null;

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
    const chess = safeCreateChess(boardFen);
    const expectedTurn = activeBranch.playerColor === 'white' ? 'w' : 'b';
    if (chess.turn() !== expectedTurn) {
      return new Map<cg.Key, cg.Key[]>();
    }
    return getLegalDests(boardFen);
  }, [
    inspectedPly,
    boardFen,
    isBusy,
    isLineComplete,
    feedback.kind,
    activeBranch.playerColor,
  ]);

  const turnColor: cg.Color = useMemo(() => {
    return safeCreateChess(displayedFen).turn() === 'w' ? 'white' : 'black';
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
      const node = getNodeInDeck(activeDeck, currentNodeId);
      const expectedTurn = activeBranch.playerColor === 'white' ? 'w' : 'b';
      const opponentTurn = activeBranch.playerColor === 'white' ? 'b' : 'w';
      if (!node || node.turn !== expectedTurn || !node.expectedMove) return;

      const evaluation = evaluatePlayerMove(node, boardFen, orig, dest);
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
          ? getNodeInDeck(activeDeck, evaluation.nextNodeId)
          : undefined;

        if (!nextNode) return;

        if (nextNode.turn === opponentTurn && nextNode.opponentReplies?.length) {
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
        node.expectedMove?.san,
        undefined,
        activeBranch.playerColor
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
      activeDeck,
      activeBranch.canonicalMoves,
      activeBranch.playerColor,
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

  const enabledDecks = useMemo(
    () => getEnabledOpenings(profile.enabledOpeningIds),
    [profile.enabledOpeningIds]
  );

  const enabledDecisionIds = useMemo(
    () => getAllDecisionIds(profile.enabledOpeningIds),
    [profile.enabledOpeningIds]
  );

  const masteryStats = useMemo(
    () => getMasteryStats(progress, enabledDecisionIds),
    [progress, enabledDecisionIds]
  );

  const dueNowCount = useMemo(
    () => getScheduleSummary(progress, enabledDecisionIds, profile).dueNowCount,
    [progress, enabledDecisionIds, profile]
  );

  const handleSelectExploreFamily = useCallback(
    (familyId: string) => {
      if (familyId === activeFamily.id) return;
      const familyDecks = getDecksInFamily(familyId);
      if (familyDecks.length === 0) return;
      const rememberedDeckId = lastDeckByFamilyRef.current[familyId];
      const targetDeck =
        familyDecks.find((d) => d.id === rememberedDeckId) ?? familyDecks[0];
      startBranchLine(targetDeck.branches[0].id);
    },
    [activeFamily.id, startBranchLine]
  );

  const handleToggleEnabledOpening = useCallback(
    (openingId: string) => {
      const current =
        profileRef.current.enabledOpeningIds &&
        profileRef.current.enabledOpeningIds.length > 0
          ? profileRef.current.enabledOpeningIds
          : OPENINGS_REGISTRY.map((d) => d.id);
      const exists = current.includes(openingId);
      if (exists && current.length <= 1) return;
      const nextIds = exists
        ? current.filter((id) => id !== openingId)
        : [...current, openingId];
      updateProfileWithSync({
        ...profileRef.current,
        enabledOpeningIds: nextIds,
      });
      setTrainSessionKey((k) => k + 1);
    },
    [updateProfileWithSync]
  );

  const handleToggleEnabledFamily = useCallback(
    (familyId: string) => {
      const family = getOpeningFamilyById(familyId);
      if (!family) return;
      const current =
        profileRef.current.enabledOpeningIds &&
        profileRef.current.enabledOpeningIds.length > 0
          ? profileRef.current.enabledOpeningIds
          : OPENINGS_REGISTRY.map((d) => d.id);
      const familySet = new Set(family.deckIds);
      const allEnabled = family.deckIds.every((id) => current.includes(id));

      let nextIds: string[];
      if (allEnabled) {
        const remaining = current.filter((id) => !familySet.has(id));
        if (remaining.length === 0) return;
        nextIds = remaining;
      } else {
        const merged = new Set(current);
        for (const id of family.deckIds) merged.add(id);
        nextIds = Array.from(merged);
      }

      updateProfileWithSync({
        ...profileRef.current,
        enabledOpeningIds: nextIds,
      });
      setTrainSessionKey((k) => k + 1);
    },
    [updateProfileWithSync]
  );

  const masteryPct =
    masteryStats.total > 0
      ? Math.round((masteryStats.learnedCount / masteryStats.total) * 100)
      : 0;

  const handleClearProgress = useCallback(() => {
    clearActiveSessionSnapshot();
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
      clearActiveSessionSnapshot();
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

  const handleRecordPlanQuiz = useCallback(
    (branchId: string, correct: boolean, questionIndex?: number) => {
      updateProfileWithSync(
        recordPlanQuizAnswer(
          profileRef.current,
          branchId,
          correct,
          new Date(),
          questionIndex
        )
      );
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
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex lg:h-dvh lg:overflow-hidden">
      {/* Десктопный левый сайдбар (lg+) */}
      <DesktopSidebar
        viewMode={viewMode}
        onSelectViewMode={setViewMode}
        analyticsSection={analyticsSection}
        onSelectAnalyticsSection={(sec) => {
          setAnalyticsSection(sec);
          setViewMode('map');
        }}
        dueNowCount={dueNowCount}
        learnedCount={masteryStats.learnedCount}
        totalCount={masteryStats.total}
        masteryPct={masteryPct}
        hasUnseenUpdate={hasUnseenUpdate}
        onOpenWhatsNew={openWhatsNew}
        muted={muted}
        onToggleMuted={() => setMuted((m) => !m)}
        siteTheme={siteTheme}
        onSelectSiteTheme={setSiteTheme}
        boardTheme={boardTheme}
        onSelectBoardTheme={setBoardTheme}
        pieceTheme={pieceTheme}
        onSelectPieceTheme={setPieceTheme}
        hasProgress={Object.keys(progress).length > 0}
        onExportJson={handleHeaderExport}
        onTriggerImportJson={() => headerFileInputRef.current?.click()}
        onClearProgress={handleClearProgress}
        canInstallPwa={pwaInstall.canInstall}
        isStandalonePwa={pwaInstall.isStandalone}
        onPromptInstallPwa={() => void pwaInstall.promptInstall()}
        authSession={authSession}
        syncStatus={syncStatus}
        lastSyncedLabel={formatLastSyncedRussian(lastSyncedAt)}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onSyncNow={() => void pullAndMergeCloud()}
        onLogout={() => void handleLogout()}
      />

      {/* Мобильная шапка (48px, скрыта на десктопе lg+) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur lg:hidden">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 lg:h-16 lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)] lg:h-9 lg:w-9">
              <Crown className="h-4 w-4 lg:h-5 lg:w-5" />
              {hasUnseenUpdate && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[var(--accent)] ring-2 ring-[var(--bg-header)] min-[420px]:hidden"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-serif-title truncate text-base font-bold tracking-tight text-[var(--text-primary)] lg:text-lg">
                  GambitForge
                </h1>
                <button
                  type="button"
                  onClick={openWhatsNew}
                  title="Что нового"
                  className="relative hidden items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-[var(--accent)] transition hover:border-[var(--accent-border)] min-[420px]:inline-flex"
                >
                  {APP_VERSION_SHORT}
                  {hasUnseenUpdate && (
                    <span
                      aria-hidden="true"
                      className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                    />
                  )}
                </button>
              </div>
              <p className="hidden truncate text-[11px] text-[var(--text-muted)] lg:block">
                {(() => {
                  if (enabledDecks.length === 1) {
                    const d = enabledDecks[0];
                    return `${d.title} · ${
                      d.playerColor === 'white' ? 'Белые' : 'Чёрные'
                    }`;
                  }
                  const hasWhite = enabledDecks.some((d) => d.playerColor === 'white');
                  const hasBlack = enabledDecks.some((d) => d.playerColor === 'black');
                  const colorText =
                    hasWhite && hasBlack
                      ? 'Белые и чёрные'
                      : hasWhite
                        ? 'Белые'
                        : 'Чёрные';
                  return `${enabledDecks.length} дебютов · ${colorText}`;
                })()}
              </p>
            </div>
          </div>

          {/* Навигация только на десктопе (lg+) */}
          <nav
            aria-label="Основные разделы"
            className="hidden items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 lg:flex"
          >
            <button
              type="button"
              onClick={() => setViewMode('train')}
              className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'train'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Brain className="h-3.5 w-3.5" />
              <span>Тренировка</span>
              {dueNowCount > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('explore')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'explore'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Ветки</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sparring')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'sparring'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Swords className="h-3.5 w-3.5" />
              <span>Спарринг</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'map'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Карта</span>
            </button>
          </nav>

          {/* Правая группа утилит */}
          <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 lg:flex-col lg:items-stretch lg:gap-1 lg:px-2.5 lg:py-1.5">
              <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" />
                <span className="font-mono">
                  <strong className="font-semibold text-[var(--text-primary)]">
                    {masteryStats.learnedCount}
                  </strong>
                  /{masteryStats.total}
                </span>
              </div>
              <div className="hidden h-1 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)] lg:block">
                <div
                  className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
                  style={{ width: `${masteryPct}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'Включить звук' : 'Выключить звук'}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] lg:h-9 lg:w-9"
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
                aria-label="Данные и оформление"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] lg:h-9 lg:px-2.5"
              >
                <Database className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Данные</span>
                <ChevronDown className="h-3 w-3 opacity-70" />
              </button>

              {dataMenuOpen && (
                <div className="absolute right-0 z-50 mt-1.5 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 shadow-2xl shadow-black/40 sm:w-72">
                  <div className="px-1.5 pb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Тема сайта
                  </div>
                  <div className="mb-2.5 grid grid-cols-3 gap-1.5 px-0.5">
                    {SITE_THEMES.map((theme) => {
                      const active = siteTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => setSiteTheme(theme.id)}
                          className={`flex flex-col items-center gap-1 rounded-lg border px-1.5 py-2 text-center text-[10px] font-medium transition ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            {theme.dots.map((dot, idx) => (
                              <span
                                key={idx}
                                className="h-2.5 w-2.5 rounded-full ring-1 ring-black/25"
                                style={{ backgroundColor: dot }}
                              />
                            ))}
                          </div>
                          <span className="leading-tight">{theme.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t border-[var(--border-subtle)] px-1.5 pt-2 pb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Тема доски
                  </div>
                  <div className="mb-2.5 grid grid-cols-3 gap-1.5 px-0.5 sm:grid-cols-5">
                    {BOARD_THEMES.map((theme) => {
                      const active = boardTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => setBoardTheme(theme.id)}
                          className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[10px] font-medium transition ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <div className="grid h-5 w-5 grid-cols-2 overflow-hidden rounded-sm ring-1 ring-black/30">
                            <span style={{ backgroundColor: theme.lightHex }} />
                            <span style={{ backgroundColor: theme.darkHex }} />
                            <span style={{ backgroundColor: theme.darkHex }} />
                            <span style={{ backgroundColor: theme.lightHex }} />
                          </div>
                          <span className="max-w-full truncate leading-tight">
                            {theme.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t border-[var(--border-subtle)] px-1.5 pt-2 pb-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Стиль фигур
                  </div>
                  <div className="mb-2.5 grid grid-cols-2 gap-1.5 px-0.5">
                    {PIECE_THEMES.map((pt) => {
                      const active = pieceTheme === pt.id;
                      return (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={() => setPieceTheme(pt.id)}
                          className={`rounded-lg border px-2 py-1.5 text-left text-[10px] font-semibold transition ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {pt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t border-[var(--border-subtle)] pt-1">
                    <button
                      type="button"
                      onClick={handleHeaderExport}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-2)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Экспорт JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => headerFileInputRef.current?.click()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-2)]"
                    >
                      <Upload className="h-3.5 w-3.5 text-[var(--success)]" />
                      Импорт JSON
                    </button>
                    {Object.keys(progress).length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearProgress}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-[var(--border-subtle)] px-2.5 py-2 pt-2.5 text-left text-xs text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Сбросить прогресс
                      </button>
                    )}

                    {!pwaInstall.isStandalone && pwaInstall.canInstall && (
                      <div className="mt-1 border-t border-[var(--border-subtle)] pt-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void pwaInstall.promptInstall();
                            setDataMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg bg-[var(--accent-soft)] px-2.5 py-2 text-left text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)]"
                        >
                          <Smartphone className="h-3.5 w-3.5 shrink-0" />
                          <span>Установить как приложение (Android)</span>
                        </button>
                      </div>
                    )}

                    {!pwaInstall.isStandalone &&
                      !pwaInstall.canInstall &&
                      pwaInstall.isMobile && (
                        <div className="mt-1 border-t border-[var(--border-subtle)] pt-1.5">
                          <button
                            type="button"
                            onClick={() => setInstallHintOpen((v) => !v)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Smartphone className="h-3.5 w-3.5 text-[var(--accent)]" />
                              Установить как приложение
                            </span>
                            <ChevronDown
                              className={`h-3 w-3 transition-transform ${
                                installHintOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {installHintOpen && (
                            <p className="px-2.5 pt-1 pb-1.5 text-[11px] leading-snug text-[var(--text-muted)]">
                              Откройте меню браузера → «Установить приложение» / «На экран Домой»
                            </p>
                          )}
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>

            {!authSession ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] lg:h-9 lg:px-3"
              >
                <User className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Войти</span>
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
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] lg:h-9 lg:px-2.5"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${syncDotClasses(
                      syncStatus
                    )}`}
                  />
                  <span className="hidden max-w-[84px] truncate font-mono sm:inline">
                    @{authSession.username}
                  </span>
                  <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
                </button>

                {accountMenuOpen && (
                  <div className="absolute right-0 z-50 mt-1.5 w-60 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-2xl shadow-black/40">
                    <div className="rounded-lg bg-[var(--bg-deep)] px-3 py-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                        <span
                          className={`h-2 w-2 rounded-full ${syncDotClasses(
                            syncStatus
                          )}`}
                        />
                        <span>{syncLabelRussian(syncStatus)}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        @{authSession.username} · {formatLastSyncedRussian(lastSyncedAt)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void pullAndMergeCloud();
                      }}
                      className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-2)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-[var(--info)]" />
                      Синхронизировать сейчас
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-[var(--border-subtle)] px-3 py-2 pt-2.5 text-left text-xs text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"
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
      </header>

      {/* Рабочая область */}
      <main className="mx-auto max-w-6xl px-3 py-2 pb-20 lg:mx-0 lg:flex lg:h-dvh lg:min-w-0 lg:flex-1 lg:max-w-none lg:flex-col lg:overflow-hidden lg:p-0">
        {hasUnseenUpdate && !bannerDismissed && (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 px-3 py-1.5 text-xs text-[var(--text-primary)] lg:hidden">
            <span className="truncate">
              ✨ Вышло обновление <strong>{APP_VERSION_SHORT}</strong>:{' '}
              {APP_CHANGELOG[0]?.title}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={openWhatsNew}
                className="rounded-md bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
              >
                Что нового
              </button>
              <button
                type="button"
                onClick={dismissUpdateBanner}
                aria-label="Скрыть уведомление об обновлении"
                className="rounded p-0.5 text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
              >
                ×
              </button>
            </div>
          </div>
        )}
        {viewMode === 'train' ? (
          <div className="flex flex-col gap-3 lg:h-full lg:gap-0 lg:overflow-hidden">
            {trainSubTab === 'fsrs' ? (
              <SmartTrainingView
                key={trainSessionKey}
                accountKey={
                  authSession ? authSession.username.toLowerCase() : 'guest'
                }
                progress={progress}
                onProgressChange={(next) => updateProgressWithSync(next)}
                profile={profile}
                onSaveNote={handleSaveNote}
                onRecordActivity={handleRecordTrainingActivity}
                onRecordPlanQuiz={handleRecordPlanQuiz}
                onSetDailyNewLimit={handleSetDailyNewLimit}
                onUnlockExtraNew={handleUnlockExtraNew}
                onSwitchToSparring={() => setViewMode('sparring')}
                onSwitchToBlitz={() => setTrainSubTab('blitz')}
                trainingScope={trainingScope}
                onChangeTrainingScope={setTrainingScope}
                onToggleEnabledOpening={handleToggleEnabledOpening}
                onToggleEnabledFamily={handleToggleEnabledFamily}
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
                onSwitchToFsrs={() => setTrainSubTab('fsrs')}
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
            activeSection={analyticsSection}
            onChangeSection={setAnalyticsSection}
          />
        ) : (
          <div className="flex flex-col gap-2.5 lg:h-full lg:flex-row lg:gap-0 lg:overflow-hidden">
            {/* Компактный 2-уровневый выбор на мобильных: Дебют -> Система */}
            {OPENING_FAMILIES.length > 1 && (
              <div className="flex flex-col gap-1.5 lg:hidden">
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
                  {OPENING_FAMILIES.map((family) => {
                    const isActiveFamily = activeFamily.id === family.id;
                    const isMulti = family.deckIds.length > 1;
                    return (
                      <button
                        key={family.id}
                        type="button"
                        onClick={() => handleSelectExploreFamily(family.id)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          isActiveFamily
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                            : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>
                          {family.playerColor === 'white' ? '♔' : '♚'}{' '}
                          {family.shortTitle}
                        </span>
                        {isMulti && (
                          <span className="rounded bg-[var(--bg-surface-2)] px-1 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                            {family.deckIds.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {activeFamilyDecks.length > 1 && (
                  <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
                    {activeFamilyDecks.map((deck) => {
                      const isActiveDeck = activeDeck.id === deck.id;
                      return (
                        <button
                          key={deck.id}
                          type="button"
                          onClick={() => startBranchLine(deck.branches[0].id)}
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                            isActiveDeck
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                              : 'border border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {deck.shortTitle}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setBranchSheetOpen(true)}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)]"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="shrink-0 rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                    {activeBranch.eco}
                  </span>
                  <span className="truncate">{activeBranch.shortName}</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              </button>

              <div className="inline-flex shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => handleToggleMode('learn')}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    mode === 'learn'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Обуч
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleMode('test')}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    mode === 'test'
                      ? 'bg-[var(--success-soft)] text-[var(--success)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Тест
                </button>
              </div>
            </div>

            <div className="desktop-board-stage lg:flex lg:h-full lg:min-w-0 lg:flex-1 lg:flex-col lg:items-center lg:justify-center lg:px-4 lg:py-2.5">
              <div className="desktop-board-slot mx-auto w-[min(100%,calc(100dvh-335px))] min-w-[236px] lg:mx-0 lg:flex lg:w-auto lg:max-w-none lg:flex-col lg:gap-1.5">
                {/* Верхняя полоса доски (десктоп) */}
                <div className="hidden h-8 items-center justify-between gap-2 px-1 text-xs lg:flex">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)] ring-1 ring-[var(--border-subtle)]">
                      {activeBranch.eco}
                    </span>
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {activeBranch.shortName}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[var(--text-muted)]">
                    <span>
                      {activeBranch.playerColor === 'white'
                        ? '♔ Белыми'
                        : '♚ Чёрными'}
                    </span>
                    {inspectedPly !== null && (
                      <span className="font-mono text-[11px] text-[var(--info)]">
                        (Полуход {inspectedPly})
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 sm:p-2 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
                  <ChessBoard
                    fen={displayedFen}
                    orientation={activeBranch.playerColor}
                    playerColor={activeBranch.playerColor}
                    interactive={dests.size > 0}
                    turnColor={turnColor}
                    movableColor={
                      dests.size > 0 ? activeBranch.playerColor : undefined
                    }
                    dests={dests}
                    lastMove={displayedLastMove}
                    check={checkColor}
                    autoShapes={autoShapes}
                    onMove={handleMove}
                  />
                </div>

                {/* Компактная полоса ходов под доской (десктоп) */}
                <div className="hidden h-8 items-center gap-1.5 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs whitespace-nowrap lg:flex">
                  {activeBranch.canonicalMoves.map((san, idx) => {
                    const plyIndex = idx + 1;
                    const isWhiteMove = idx % 2 === 0;
                    const moveNum = Math.floor(idx / 2) + 1;
                    const isPlayed = plyIndex <= playedPlyCount;
                    const canInspect = isPlayed && plyIndex >= 3;
                    const activePly = inspectedPly ?? playedPlyCount;
                    const isSelected = plyIndex === activePly;
                    const isPlayerMove =
                      activeBranch.playerColor === 'white'
                        ? isWhiteMove
                        : !isWhiteMove;
                    const hideAnswer =
                      mode === 'test' &&
                      !isPlayed &&
                      isPlayerMove &&
                      !isLineComplete;

                    return (
                      <span
                        key={plyIndex}
                        className="inline-flex items-center gap-1"
                      >
                        {isWhiteMove && (
                          <span className="text-[var(--text-muted)]/60">
                            {moveNum}.
                          </span>
                        )}
                        {canInspect ? (
                          <button
                            type="button"
                            onClick={() =>
                              setInspectedPly(
                                plyIndex === playedPlyCount ? null : plyIndex
                              )
                            }
                            className={`rounded px-1.5 py-0.5 transition ${
                              isSelected
                                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                                : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                            }`}
                          >
                            {san}
                          </button>
                        ) : (
                          <span className="rounded px-1 py-0.5 text-[var(--text-muted)]/55">
                            {hideAnswer ? '???' : san}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <ConceptPanel
              branches={activeDeck.branches}
              defenseGroups={activeDeck.defenseGroups}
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
              statsSource={activeDeck.description}
              onHint={handleHint}
              onResetLine={() => startBranchLine(activeBranch.id)}
              onTryAgain={handleTryAgain}
              onTrainBranch={handleTrainBranch}
              mobilePickerOpen={branchSheetOpen}
              onCloseMobilePicker={() => setBranchSheetOpen(false)}
              desktopHeaderSlot={
                OPENING_FAMILIES.length > 1 ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {OPENING_FAMILIES.map((family) => {
                        const isActiveFamily = activeFamily.id === family.id;
                        const isMulti = family.deckIds.length > 1;
                        return (
                          <button
                            key={family.id}
                            type="button"
                            onClick={() => handleSelectExploreFamily(family.id)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              isActiveFamily
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                                : 'border border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span>
                              {family.playerColor === 'white' ? '♔' : '♚'}{' '}
                              {family.shortTitle}
                            </span>
                            {isMulti && (
                              <span className="rounded bg-[var(--bg-surface-2)] px-1 font-mono text-[10px]">
                                {family.deckIds.length}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {activeFamilyDecks.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {activeFamilyDecks.map((deck) => {
                          const isActiveDeck = activeDeck.id === deck.id;
                          return (
                            <button
                              key={deck.id}
                              type="button"
                              onClick={() => startBranchLine(deck.branches[0].id)}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                                isActiveDeck
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                                  : 'border border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {deck.shortTitle}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null
              }
            />
          </div>
        )}
      </main>

      {/* Нижняя панель навигации на мобильных (до lg) */}
      <nav
        aria-label="Мобильная навигация"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <div className="grid grid-cols-4">
          <button
            type="button"
            onClick={() => setViewMode('train')}
            className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
              viewMode === 'train'
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <div className="relative">
              <Brain className="h-4 w-4" />
              {dueNowCount > 0 && (
                <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-[var(--accent)]" />
              )}
            </div>
            <span>Тренировка</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('explore')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
              viewMode === 'explore'
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>Ветки</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('sparring')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
              viewMode === 'sparring'
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <Swords className="h-4 w-4" />
            <span>Спарринг</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
              viewMode === 'map'
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <MapIcon className="h-4 w-4" />
            <span>Карта</span>
          </button>
        </div>
      </nav>

      <input
        ref={headerFileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleHeaderImport}
        className="hidden"
      />

      <AuthModal
        open={authModalOpen}
        localProgress={progress}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      <WhatsNewModal
        open={whatsNewOpen}
        onClose={() => setWhatsNewOpen(false)}
      />
    </div>
  );
}

export default App;
