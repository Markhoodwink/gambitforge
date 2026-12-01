import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Flag,
  Play,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Swords,
  X,
} from 'lucide-react';
import { Rating } from 'ts-fsrs';
import { ChessBoard } from './ChessBoard';
import {
  OPENINGS_REGISTRY,
  OPENING_FAMILIES,
  getDecksInFamily,
  getFamilyForDeck,
  getNodeInDeck,
  getOpeningById,
} from '../data/openingsRegistry';
import { safeCreateChess } from '../engine/chessUtils';
import { playMoveSound } from '../engine/cognitiveEngine';
import { getLegalDests, normalizeFen, toUci } from '../engine/openingGraph';
import { gradeNodeWithFsrs } from '../engine/progressStore';
import {
  buildSparringBook,
  classifyWhiteMove,
  findCrossDeckMatchForMove,
  getMoveNumberFromPlyIndex,
  getSparringBookMoves,
  type MoveQuality,
  type SparringFocus,
  type SparringMoveRecord,
  type SparringTheoryStatus,
} from '../engine/sparringEngine';
import {
  stockfishEngine,
  type EngineStatus,
} from '../engine/stockfishWorker';
import type { OpeningId, PlayerColor, ProgressMap } from '../types/opening';

export interface SparringViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  onGameReviewed?: () => void;
  muted: boolean;
}

const FOCUS_OPTIONS: Array<{ value: SparringFocus; label: string }> = [
  { value: 'all', label: 'Все ветки (по частоте)' },
  { value: 'weak', label: 'Слабые ветки' },
  { value: '2... e6', label: 'Отказанный (2... e6)' },
  { value: '2... c6', label: 'Славянская (2... c6)' },
  { value: '2... dxc4', label: 'Принятый (2... dxc4)' },
  { value: '2... Nf6', label: 'Маршалл (2... Nf6)' },
  { value: '2... e5', label: 'Альбин (2... e5)' },
];

function formatCp(cp: number | undefined): string {
  if (cp === undefined) return '0.0';
  const pawns = cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function qualityBadge(quality: MoveQuality | undefined): {
  label: string;
  cls: string;
} {
  if (quality === 'theory') {
    return {
      label: 'Теория',
      cls: 'bg-[var(--success-soft)] text-[var(--success)] ring-[var(--success-border)]',
    };
  }
  if (quality === 'excellent') {
    return {
      label: 'Отличный ход',
      cls: 'bg-[var(--info-soft)] text-[var(--info)] ring-[var(--info-border)]',
    };
  }
  if (quality === 'inaccuracy') {
    return {
      label: 'Неточность',
      cls: 'bg-[var(--accent-soft)] text-[var(--accent)] ring-[var(--accent-border)]',
    };
  }
  return {
    label: 'Ошибка',
    cls: 'bg-[var(--danger-soft)] text-[var(--danger)] ring-[var(--danger-border)]',
  };
}

export function SparringView({
  progress,
  onProgressChange,
  onGameReviewed,
  muted,
}: SparringViewProps) {
  const [selectedOpeningId, setSelectedOpeningId] = useState<OpeningId>(
    () => OPENINGS_REGISTRY[0]?.id ?? 'queens-gambit'
  );
  const activeDeck = useMemo(
    () => getOpeningById(selectedOpeningId) ?? OPENINGS_REGISTRY[0],
    [selectedOpeningId]
  );
  const activeFamily = useMemo(
    () => getFamilyForDeck(activeDeck.id) ?? OPENING_FAMILIES[0],
    [activeDeck.id]
  );
  const familyDecks = useMemo(
    () => getDecksInFamily(activeFamily.id),
    [activeFamily.id]
  );
  const playerColor: PlayerColor = activeDeck?.playerColor ?? 'white';
  const playerTurnChar = playerColor === 'white' ? 'w' : 'b';
  const opponentTurnChar = playerColor === 'white' ? 'b' : 'w';

  const focusOptions = useMemo<Array<{ value: SparringFocus; label: string }>>(
    () => {
      if (activeDeck?.id === 'queens-gambit') {
        return FOCUS_OPTIONS;
      }
      const base: Array<{ value: SparringFocus; label: string }> = [
        { value: 'all', label: 'Все ветки (по частоте)' },
        { value: 'weak', label: 'Слабые ветки' },
      ];
      for (const grp of activeDeck?.defenseGroups ?? []) {
        base.push({ value: grp.id as SparringFocus, label: grp.label });
      }
      return base;
    },
    [activeDeck]
  );

  const [style, setStyle] = useState<'deviate' | 'book_only'>('deviate');
  const [focus, setFocus] = useState<SparringFocus>('all');
  const [startFromMoveOne, setStartFromMoveOne] = useState<boolean>(true);
  const [instantTheoryCheck, setInstantTheoryCheck] = useState<boolean>(true);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(() =>
    stockfishEngine.getStatus()
  );

  const sparringBook = useMemo(
    () => buildSparringBook(activeDeck, focus),
    [activeDeck, focus]
  );

  const [fen, setFen] = useState<string>(() => new Chess().fen());
  const [lastMove, setLastMove] = useState<[cg.Key, cg.Key] | undefined>(
    undefined
  );
  const [moveHistory, setMoveHistory] = useState<SparringMoveRecord[]>([]);
  const [theoryStatus, setTheoryStatus] =
    useState<SparringTheoryStatus>('in_book');
  const [expectedTheoryMoveLabel, setExpectedTheoryMoveLabel] = useState<
    string | null
  >(null);
  const [deviationMoveNumber, setDeviationMoveNumber] = useState<number | null>(
    null
  );
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [phase, setPhase] = useState<'playing' | 'analyzing' | 'review'>(
    'playing'
  );
  const [analysisProgress, setAnalysisProgress] = useState<{
    done: number;
    total: number;
  }>({ done: 0, total: 0 });
  const [selectedReviewPly, setSelectedReviewPly] = useState<number | null>(
    null
  );
  const [theoryWarning, setTheoryWarning] = useState<string | null>(null);
  const [sentToFsrs, setSentToFsrs] = useState<boolean>(false);
  const [mobileSetupOpen, setMobileSetupOpen] = useState<boolean>(false);

  const mutedRef = useRef<boolean>(muted);
  const timersRef = useRef<number[]>([]);
  const sessionTokenRef = useRef<number>(0);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    let mounted = true;
    void stockfishEngine.init().then((st) => {
      if (mounted) setEngineStatus(st);
    });
    return () => {
      mounted = false;
      for (const id of timersRef.current) window.clearTimeout(id);
    };
  }, []);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const runPostGameAnalysis = useCallback(
    async (records: SparringMoveRecord[], token: number) => {
      const playerMoves = records.filter(
        (r) => r.color === playerTurnChar && r.moveNumber >= 3
      );
      if (playerMoves.length === 0) {
        setPhase('review');
        setSelectedReviewPly(records.length > 0 ? records.length : null);
        return;
      }

      setPhase('analyzing');
      setAnalysisProgress({ done: 0, total: playerMoves.length });

      const updated = [...records];
      let done = 0;

      for (let i = 0; i < updated.length; i += 1) {
        if (sessionTokenRef.current !== token) return;
        const rec = updated[i];
        if (rec.color !== playerTurnChar || rec.moveNumber < 3) continue;

        const evalBefore = await stockfishEngine.evaluatePosition(
          rec.fenBefore,
          10
        );
        const evalAfter = await stockfishEngine.evaluatePosition(
          rec.fenAfter,
          10
        );
        if (sessionTokenRef.current !== token) return;

        const cpLoss =
          playerColor === 'white'
            ? Math.max(0, evalBefore.scoreCp - evalAfter.scoreCp)
            : Math.max(0, evalAfter.scoreCp - evalBefore.scoreCp);
        const quality = classifyWhiteMove({
          isBookMove: rec.isBook,
          cpLoss,
        });

        updated[i] = {
          ...rec,
          evalBeforeCp: evalBefore.scoreCp,
          evalAfterCp: evalAfter.scoreCp,
          bestMoveUci: evalBefore.bestMoveUci,
          bestMoveSan: evalBefore.bestMoveSan,
          quality,
        };
        done += 1;
        setAnalysisProgress({ done, total: playerMoves.length });
      }

      if (sessionTokenRef.current !== token) return;
      setMoveHistory(updated);
      setPhase('review');
      onGameReviewed?.();
      const firstIssue = updated.find(
        (m) => m.quality === 'mistake' || m.quality === 'inaccuracy'
      );
      setSelectedReviewPly(
        firstIssue ? firstIssue.ply : updated[updated.length - 1]?.ply ?? null
      );
    },
    [onGameReviewed, playerColor, playerTurnChar]
  );

  const playOpponentTurn = useCallback(
    async (
      currentFen: string,
      currentHistory: SparringMoveRecord[],
      currentStatus: SparringTheoryStatus,
      devMoveNum: number | null,
      token: number
    ) => {
      const chess = new Chess(currentFen);
      if (chess.isGameOver()) {
        void runPostGameAnalysis(currentHistory, token);
        return;
      }

      const plyIndex = currentHistory.length;
      const moveNumber = getMoveNumberFromPlyIndex(plyIndex);
      const minDeviationPly = activeDeck?.rootMovesSan.length ?? 0;
      const bookMoves =
        currentStatus === 'in_book'
          ? getSparringBookMoves(sparringBook, currentFen)
          : [];
      const allowDeviation =
        style === 'deviate' &&
        currentStatus === 'in_book' &&
        plyIndex >= minDeviationPly;

      setIsThinking(true);
      const reply = await stockfishEngine.getOpponentMove(currentFen, style, {
        progress,
        focus,
        alreadyDeviated: currentStatus !== 'in_book',
        deviationProbability: 0.22,
        bookMoves,
        allowDeviation,
        plyIndex,
        minDeviationPly,
      });

      if (sessionTokenRef.current !== token) return;

      const timerId = window.setTimeout(() => {
        if (sessionTokenRef.current !== token) return;
        const moveChess = new Chess(currentFen);
        const moveRes = moveChess.move(reply.san);
        if (!moveRes) {
          setIsThinking(false);
          return;
        }

        const nextFen = moveChess.fen();
        let nextStatus: SparringTheoryStatus = currentStatus;
        if (currentStatus === 'in_book') {
          if (reply.isDeviation) {
            nextStatus = 'opponent_deviated';
          } else if (
            bookMoves.length === 0 ||
            (getSparringBookMoves(sparringBook, nextFen).length === 0 &&
              moveNumber >= 6)
          ) {
            nextStatus = 'book_completed';
          }
        }
        const nextDevMove =
          devMoveNum ?? (reply.isDeviation ? moveNumber : null);

        const newRecord: SparringMoveRecord = {
          ply: plyIndex + 1,
          moveNumber,
          color: opponentTurnChar,
          san: moveRes.san,
          uci: toUci(moveRes),
          from: moveRes.from,
          to: moveRes.to,
          fenBefore: currentFen,
          fenAfter: nextFen,
          isBook: reply.isBook,
          isDeviation: reply.isDeviation,
        };

        const nextHistory = [...currentHistory, newRecord];
        setFen(nextFen);
        setLastMove([moveRes.from as cg.Key, moveRes.to as cg.Key]);
        setMoveHistory(nextHistory);
        setTheoryStatus(nextStatus);
        setDeviationMoveNumber(nextDevMove);
        setIsThinking(false);
        playMoveSound(moveRes.captured ? 'capture' : 'move', mutedRef.current);

        if (moveChess.isGameOver()) {
          void runPostGameAnalysis(nextHistory, token);
        }
      }, 280);
      timersRef.current.push(timerId);
    },
    [
      style,
      progress,
      focus,
      runPostGameAnalysis,
      opponentTurnChar,
      sparringBook,
      activeDeck,
    ]
  );

  const startNewGame = useCallback(() => {
    clearTimers();
    sessionTokenRef.current += 1;
    const token = sessionTokenRef.current;

    setPhase('playing');
    setSelectedReviewPly(null);
    setTheoryWarning(null);
    setSentToFsrs(false);
    setTheoryStatus('in_book');
    setExpectedTheoryMoveLabel(null);
    setDeviationMoveNumber(null);

    if (startFromMoveOne) {
      const startFen = new Chess().fen();
      setFen(startFen);
      setLastMove(undefined);
      setMoveHistory([]);
      if (playerColor === 'black') {
        void playOpponentTurn(startFen, [], 'in_book', null, token);
      } else {
        setIsThinking(false);
      }
    } else {
      const seedChess = new Chess();
      const seedMoves = activeDeck?.rootMovesSan ?? ['d4', 'd5', 'c4'];
      const seedRecords: SparringMoveRecord[] = [];
      let lastSeedMove: [cg.Key, cg.Key] | undefined;
      for (const san of seedMoves) {
        const before = seedChess.fen();
        const plyIdx = seedRecords.length;
        const m = seedChess.move(san);
        lastSeedMove = [m.from as cg.Key, m.to as cg.Key];
        seedRecords.push({
          ply: plyIdx + 1,
          moveNumber: getMoveNumberFromPlyIndex(plyIdx),
          color: m.color,
          san: m.san,
          uci: toUci(m),
          from: m.from,
          to: m.to,
          fenBefore: before,
          fenAfter: seedChess.fen(),
          isBook: true,
          isDeviation: false,
        });
      }
      const seededFen = seedChess.fen();
      setFen(seededFen);
      setLastMove(lastSeedMove);
      setMoveHistory(seedRecords);
      if (seedChess.turn() !== playerTurnChar) {
        void playOpponentTurn(seededFen, seedRecords, 'in_book', null, token);
      } else {
        setIsThinking(false);
      }
    }
  }, [clearTimers, startFromMoveOne, playOpponentTurn, activeDeck, playerColor, playerTurnChar]);

  const handleUndoPlayerMove = useCallback(() => {
    if (phase !== 'playing' || moveHistory.length === 0) return;
    clearTimers();
    sessionTokenRef.current += 1;
    setIsThinking(false);

    let cutIdx = moveHistory.findIndex(
      (m) => m.color === playerTurnChar && m.isDeviation
    );
    if (cutIdx < 0) {
      cutIdx = moveHistory.length - 1;
      while (cutIdx >= 0 && moveHistory[cutIdx].color !== playerTurnChar) {
        cutIdx -= 1;
      }
    }
    if (cutIdx < 0) return;

    const targetRec = moveHistory[cutIdx];
    const trimmed = moveHistory.slice(0, cutIdx);
    const prevRec = trimmed[trimmed.length - 1];

    setMoveHistory(trimmed);
    setFen(targetRec.fenBefore);
    setLastMove(
      prevRec ? [prevRec.from as cg.Key, prevRec.to as cg.Key] : undefined
    );
    setTheoryStatus('in_book');
    setTheoryWarning(null);
    setExpectedTheoryMoveLabel(null);
    setDeviationMoveNumber(null);
  }, [phase, moveHistory, clearTimers, playerTurnChar]);

  const handlePlayerMove = useCallback(
    (orig: cg.Key, dest: cg.Key) => {
      if (phase !== 'playing' || isThinking) return;
      const chess = new Chess(fen);
      if (chess.turn() !== playerTurnChar) return;

      const plyIndex = moveHistory.length;
      const moveNum = getMoveNumberFromPlyIndex(plyIndex);
      let played;
      try {
        played = chess.move({ from: orig, to: dest, promotion: 'q' });
      } catch {
        return;
      }
      if (!played) return;

      const nextFen = chess.fen();
      const bookMoves =
        theoryStatus === 'in_book' ? getSparringBookMoves(sparringBook, fen) : [];
      const isBookMove =
        theoryStatus === 'in_book' &&
        bookMoves.some((m) => m.san === played.san);
      const isPlayerDev =
        theoryStatus === 'in_book' && bookMoves.length > 0 && !isBookMove;

      const expectedSan = bookMoves[0]?.san;
      const nodeInDeck = getNodeInDeck(activeDeck, normalizeFen(fen));
      const missedNodeId =
        isPlayerDev && nodeInDeck ? nodeInDeck.id : undefined;

      let nextStatus: SparringTheoryStatus = theoryStatus;
      let nextDevMove = deviationMoveNumber;

      if (theoryStatus === 'in_book') {
        if (isPlayerDev) {
          nextStatus = 'player_deviated';
          nextDevMove = moveNum;
          const expectedLabel = expectedSan
            ? `${moveNum}${playerTurnChar === 'w' ? '.' : '...'} ${expectedSan}`
            : null;
          setExpectedTheoryMoveLabel(expectedLabel);
          setDeviationMoveNumber(moveNum);
          if (instantTheoryCheck && expectedLabel) {
            const playedLabel = `${moveNum}${playerTurnChar === 'w' ? '.' : '...'} ${played.san}`;
            const crossDeck = findCrossDeckMatchForMove(
              activeDeck,
              fen,
              played.san,
              OPENINGS_REGISTRY
            );
            setTheoryWarning(
              crossDeck
                ? `Вы сыграли ${playedLabel} (это «${crossDeck.shortTitle}»). В «${activeDeck.shortTitle}» по теории: ${expectedLabel}`
                : `Вы ушли с теории на ходе ${moveNum}. По теории здесь: ${expectedLabel}`
            );
          } else {
            setTheoryWarning(null);
          }
        } else if (
          bookMoves.length === 0 ||
          (getSparringBookMoves(sparringBook, nextFen).length === 0 &&
            moveNum >= 6)
        ) {
          nextStatus = 'book_completed';
          setTheoryWarning(null);
        } else {
          setTheoryWarning(null);
        }
      }

      const record: SparringMoveRecord = {
        ply: plyIndex + 1,
        moveNumber: moveNum,
        color: playerTurnChar,
        san: played.san,
        uci: toUci(played),
        from: played.from,
        to: played.to,
        fenBefore: fen,
        fenAfter: nextFen,
        isBook: isBookMove,
        isDeviation: isPlayerDev,
        missedNodeId,
      };

      const nextHistory = [...moveHistory, record];

      setFen(nextFen);
      setLastMove([orig, dest]);
      setMoveHistory(nextHistory);
      setTheoryStatus(nextStatus);
      playMoveSound(played.captured ? 'capture' : 'move', mutedRef.current);

      const reachedEnd =
        chess.isGameOver() ||
        moveNum >= 12 ||
        (nextStatus === 'in_book' && moveNum >= 10) ||
        (nextStatus === 'book_completed' && moveNum >= 12) ||
        ((nextStatus === 'opponent_deviated' ||
          nextStatus === 'player_deviated') &&
          nextDevMove !== null &&
          moveNum >= Math.min(12, nextDevMove + 2));

      if (reachedEnd) {
        void runPostGameAnalysis(nextHistory, sessionTokenRef.current);
        return;
      }

      void playOpponentTurn(
        nextFen,
        nextHistory,
        nextStatus,
        nextDevMove,
        sessionTokenRef.current
      );
    },
    [
      phase,
      isThinking,
      fen,
      theoryStatus,
      sparringBook,
      instantTheoryCheck,
      moveHistory,
      deviationMoveNumber,
      runPostGameAnalysis,
      playOpponentTurn,
      activeDeck,
      playerTurnChar,
    ]
  );

  const missedRepertoireIds = useMemo(
    () =>
      Array.from(
        new Set(
          moveHistory
            .map((m) => m.missedNodeId)
            .filter((id): id is string => Boolean(id))
        )
      ),
    [moveHistory]
  );

  const handleSendMistakesToFsrs = useCallback(() => {
    let next = progress;
    for (const id of missedRepertoireIds) {
      next = gradeNodeWithFsrs(next, id, Rating.Again, null).nextProgress;
    }
    onProgressChange(next);
    setSentToFsrs(true);
  }, [missedRepertoireIds, progress, onProgressChange]);

  const reviewedMove = useMemo(() => {
    if (phase !== 'review' || selectedReviewPly === null) return null;
    return moveHistory.find((m) => m.ply === selectedReviewPly) ?? null;
  }, [phase, selectedReviewPly, moveHistory]);

  const displayedFen = reviewedMove ? reviewedMove.fenAfter : fen;
  const displayedLastMove: [cg.Key, cg.Key] | undefined = reviewedMove
    ? [reviewedMove.from as cg.Key, reviewedMove.to as cg.Key]
    : lastMove;

  const dests = useMemo(() => {
    if (phase !== 'playing' || isThinking) {
      return new Map<cg.Key, cg.Key[]>();
    }
    const chess = safeCreateChess(fen);
    if (chess.turn() !== playerTurnChar) return new Map<cg.Key, cg.Key[]>();
    return getLegalDests(fen);
  }, [phase, isThinking, fen, playerTurnChar]);

  const turnColor: cg.Color = useMemo(
    () => (safeCreateChess(displayedFen).turn() === 'w' ? 'white' : 'black'),
    [displayedFen]
  );

  const checkColor = useMemo(() => {
    const chess = safeCreateChess(displayedFen);
    if (!chess.inCheck()) return false;
    return chess.turn() === 'w' ? 'white' : 'black';
  }, [displayedFen]);

  const autoShapes = useMemo<DrawShape[]>(() => {
    if (phase !== 'review' || !reviewedMove || reviewedMove.color !== playerTurnChar) {
      return [];
    }
    const shapes: DrawShape[] = [];
    if (reviewedMove.bestMoveUci && reviewedMove.bestMoveUci.length >= 4) {
      shapes.push({
        orig: reviewedMove.bestMoveUci.slice(0, 2) as cg.Key,
        dest: reviewedMove.bestMoveUci.slice(2, 4) as cg.Key,
        brush: 'green',
      });
    }
    if (
      (reviewedMove.quality === 'inaccuracy' ||
        reviewedMove.quality === 'mistake') &&
      reviewedMove.uci !== reviewedMove.bestMoveUci
    ) {
      shapes.push({
        orig: reviewedMove.from as cg.Key,
        dest: reviewedMove.to as cg.Key,
        brush: 'red',
      });
    }
    return shapes;
  }, [phase, reviewedMove, playerTurnChar]);

  const stepReviewPly = (dir: -1 | 1) => {
    if (moveHistory.length === 0) return;
    const currentIdx = moveHistory.findIndex((m) => m.ply === selectedReviewPly);
    const nextIdx =
      currentIdx === -1
        ? moveHistory.length - 1
        : Math.max(0, Math.min(moveHistory.length - 1, currentIdx + dir));
    setSelectedReviewPly(moveHistory[nextIdx].ply);
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:flex-row lg:gap-0 lg:overflow-hidden">
      {/* Мобильная 1-строчная панель статуса / запуска спарринга */}
      <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 lg:hidden">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          {phase === 'playing' ? (
            theoryStatus === 'opponent_deviated' ? (
              <span className="inline-flex items-center gap-1 truncate font-semibold text-[var(--accent)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Соперник ушёл с теории!
              </span>
            ) : theoryStatus === 'player_deviated' ? (
              <span className="inline-flex items-center gap-1 truncate font-semibold text-[var(--danger)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Вы ушли с теории
              </span>
            ) : theoryStatus === 'book_completed' ? (
              <span className="inline-flex items-center gap-1 truncate font-semibold text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                Теория пройдена · Stockfish
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 truncate font-semibold text-[var(--success)]">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--success)]" />
                {isThinking
                  ? 'Соперник думает...'
                  : `📖 В теории · ход ${Math.min(10, getMoveNumberFromPlyIndex(moveHistory.length))} из 10`}
              </span>
            )
          ) : phase === 'analyzing' ? (
            <span className="inline-flex items-center gap-1.5 text-[var(--info)]">
              <Activity className="h-3.5 w-3.5 animate-pulse" />
              Анализ {analysisProgress.done}/{analysisProgress.total}
            </span>
          ) : (
            <span className="font-semibold text-[var(--accent)]">Разбор партии</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {phase === 'playing' && moveHistory.length > 0 && (
            <button
              type="button"
              onClick={() =>
                void runPostGameAnalysis(moveHistory, sessionTokenRef.current)
              }
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
            >
              <Flag className="h-3 w-3 text-[var(--accent)]" />
              Завершить
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileSetupOpen(true)}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]"
          >
            <SlidersHorizontal className="h-3 w-3" />
            Настройки
          </button>
        </div>
      </div>

      <div className="contents">
        {/* Доска */}
        <div className="desktop-board-stage lg:flex lg:h-full lg:min-w-0 lg:flex-1 lg:flex-col lg:items-center lg:justify-center lg:px-4 lg:py-2.5">
          <div className="desktop-board-slot mx-auto w-[min(100%,calc(100dvh-315px))] min-w-[236px] lg:mx-0 lg:flex lg:w-auto lg:max-w-none lg:flex-col lg:gap-1.5">
            {/* Верхняя полоса соперника (десктоп) */}
            <div className="hidden h-8 items-center justify-between px-1 text-xs lg:flex">
              <div className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-[var(--info)]" />
                <span className="font-semibold text-[var(--text-primary)]">
                  {engineStatus === 'ready'
                    ? 'Stockfish 19'
                    : engineStatus === 'initializing'
                      ? 'Загрузка Stockfish...'
                      : 'Резервный движок'}
                </span>
                <span className="text-[var(--text-muted)]">· {activeDeck?.shortTitle}</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {isThinking ? 'Соперник думает...' : 'Готов'}
              </span>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 sm:p-2 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
              <ChessBoard
                fen={displayedFen}
                orientation={playerColor}
                playerColor={playerColor}
                interactive={dests.size > 0}
                turnColor={turnColor}
                movableColor={dests.size > 0 ? playerColor : undefined}
                dests={dests}
                lastMove={displayedLastMove}
                check={checkColor}
                autoShapes={autoShapes}
                onMove={handlePlayerMove}
              />

              <div className="mt-2 hidden h-8 items-center justify-between px-1 text-xs text-[var(--text-muted)] lg:mt-1 lg:flex">
                <span>
                  {phase === 'review'
                    ? 'Режим разбора партии'
                    : isThinking
                      ? 'Соперник думает...'
                      : playerColor === 'white'
                        ? 'Ваш ход за белых'
                        : 'Ваш ход за чёрных'}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Ходов в партии: {Math.ceil(moveHistory.length / 2)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Пристыкованная правая / нижняя панель спарринга и разбора */}
        <aside className="flex flex-col gap-3 lg:h-full lg:w-[390px] lg:shrink-0 lg:gap-0 lg:border-l lg:border-[var(--border-subtle)] lg:bg-[var(--bg-surface)] xl:w-[430px]">
          {/* Закреплённые настройки спарринга (десктоп) */}
          <div className="hidden shrink-0 space-y-2 border-b border-[var(--border-subtle)] p-3.5 lg:block">
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
              <button
                type="button"
                onClick={() => setStyle('deviate')}
                className={`rounded-md py-1.5 text-[11px] font-semibold transition ${
                  style === 'deviate'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                С отклонениями
              </button>
              <button
                type="button"
                onClick={() => setStyle('book_only')}
                className={`rounded-md py-1.5 text-[11px] font-semibold transition ${
                  style === 'book_only'
                    ? 'bg-[var(--success-soft)] text-[var(--success)] ring-1 ring-[var(--success-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Строго по теории
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {OPENING_FAMILIES.length > 1 && (
                <>
                  <select
                    aria-label="Дебют для спарринга"
                    value={activeFamily.id}
                    onChange={(e) => {
                      const nextDecks = getDecksInFamily(e.target.value);
                      if (nextDecks[0]) {
                        setSelectedOpeningId(nextDecks[0].id);
                        setFocus('all');
                      }
                    }}
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-border)] focus:outline-none"
                  >
                    {OPENING_FAMILIES.map((family) => (
                      <option key={family.id} value={family.id}>
                        {family.playerColor === 'white' ? '♔' : '♚'} {family.shortTitle}
                      </option>
                    ))}
                  </select>

                  {familyDecks.length > 1 && (
                    <select
                      aria-label="Система для спарринга"
                      value={selectedOpeningId}
                      onChange={(e) => {
                        setSelectedOpeningId(e.target.value as OpeningId);
                        setFocus('all');
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-border)] focus:outline-none"
                    >
                      {familyDecks.map((deck) => (
                        <option key={deck.id} value={deck.id}>
                          {deck.shortTitle}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}

              <select
                aria-label="Фильтр веток для спарринга"
                value={focus}
                onChange={(e) => setFocus(e.target.value as SparringFocus)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-border)] focus:outline-none"
              >
                {focusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-[var(--text-muted)]">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={startFromMoveOne}
                  onChange={(e) => setStartFromMoveOne(e.target.checked)}
                  className="rounded border-[var(--border-strong)] bg-[var(--bg-deep)] accent-[var(--accent)]"
                />
                С 1-го хода
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={instantTheoryCheck}
                  onChange={(e) => setInstantTheoryCheck(e.target.checked)}
                  className="rounded border-[var(--border-strong)] bg-[var(--bg-deep)] accent-[var(--accent)]"
                />
                Проверка теории
              </label>
            </div>
          </div>

          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:rounded-none lg:border-0 lg:p-3.5">
            <div className="mb-3 hidden flex-wrap items-center justify-between gap-2 lg:flex">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-[var(--accent)]" />
                <h2 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
                  {phase === 'review'
                    ? 'Разбор партии (Stockfish)'
                    : phase === 'analyzing'
                      ? 'Анализ партии...'
                      : 'Статус партии'}
                </h2>
              </div>

              {phase === 'playing' &&
                (theoryStatus === 'opponent_deviated' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Соперник ушёл с теории!
                  </span>
                ) : theoryStatus === 'player_deviated' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--danger-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--danger)] ring-1 ring-[var(--danger-border)]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Вы ушли с теории
                  </span>
                ) : theoryStatus === 'book_completed' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)] ring-1 ring-[var(--success-border)]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    ✓ Теория пройдена (до 10-го хода)!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)] ring-1 ring-[var(--success-border)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
                    📖 В теории · ход{' '}
                    {Math.min(10, getMoveNumberFromPlyIndex(moveHistory.length))}{' '}
                    из 10
                  </span>
                ))}
            </div>

            {phase === 'playing' &&
              !(
                theoryStatus === 'player_deviated' &&
                instantTheoryCheck &&
                theoryWarning
              ) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs leading-snug text-[var(--text-muted)] lg:text-sm">
                    {theoryStatus === 'opponent_deviated'
                      ? 'Соперник ушёл с теории! Накажите за неточность самостоятельно.'
                      : theoryStatus === 'player_deviated'
                        ? `Вы ушли с теории.${expectedTheoryMoveLabel ? ` По теории здесь: ${expectedTheoryMoveLabel}` : ''}`
                        : theoryStatus === 'book_completed'
                          ? '✓ Теория пройдена (до 10-го хода)! Играем миттельшпиль против Stockfish.'
                          : moveHistory.length === 0
                            ? `Сыграйте партию по памяти без подсказок (${playerColor === 'white' ? 'начните с 1. d4' : 'выберите «Новая партия»'}).`
                            : 'Продолжайте игру по памяти без подсказок.'}
                  </p>

                  {moveHistory.length === 0 && (
                    <button
                      type="button"
                      onClick={startNewGame}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] lg:hidden"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Новая партия ({startFromMoveOne ? 'с 1-го хода' : 'с 3-го хода'})
                    </button>
                  )}
                </div>
              )}

            {theoryWarning && phase === 'playing' && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]">
                <span>{theoryWarning}</span>
                {instantTheoryCheck &&
                  theoryStatus === 'player_deviated' &&
                  moveHistory.some((m) => m.color === playerTurnChar) && (() => {
                    const devIdx = moveHistory.findIndex(
                      (m) => m.color === playerTurnChar && m.isDeviation
                    );
                    const hasSubsequentPlayerMoves =
                      devIdx >= 0 &&
                      moveHistory
                        .slice(devIdx + 1)
                        .some((m) => m.color === playerTurnChar);
                    return (
                      <button
                        type="button"
                        onClick={handleUndoPlayerMove}
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)] transition hover:border-[var(--accent-border)]"
                      >
                        {hasSubsequentPlayerMoves && deviationMoveNumber
                          ? `↩ Вернуться к ходу ${deviationMoveNumber}`
                          : '↩ Переиграть ход'}
                      </button>
                    );
                  })()}
              </div>
            )}

            {phase === 'analyzing' && (
              <div className="mt-1 space-y-2">
                <div className="flex items-center gap-2 text-xs text-[var(--info)]">
                  <Activity className="h-4 w-4 animate-pulse" />
                  <span>
                    Оцениваем ходы {playerColor === 'white' ? 'белых' : 'чёрных'} (
                    {analysisProgress.done}/{analysisProgress.total})...
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
                  <div
                    className="h-full rounded-full bg-[var(--info)] transition-all duration-200"
                    style={{
                      width: `${
                        analysisProgress.total > 0
                          ? Math.round(
                              (analysisProgress.done / analysisProgress.total) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Мобильная горизонтальная лента ходов при разборе партии */}
            {phase === 'review' && moveHistory.length > 0 && (
              <div className="space-y-2 lg:hidden">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepReviewPly(-1)}
                    aria-label="Предыдущий ход разбора"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <div className="flex flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2 py-1.5 font-mono text-xs whitespace-nowrap">
                    {moveHistory.map((rec) => {
                      const isSelected = selectedReviewPly === rec.ply;
                      const dotColor =
                        rec.color === 'b'
                          ? rec.isDeviation
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--text-muted)]/35'
                          : rec.quality === 'mistake'
                            ? 'bg-[var(--danger-bg)]'
                            : rec.quality === 'inaccuracy'
                              ? 'bg-[var(--accent)]'
                              : 'bg-[var(--success)]';

                      return (
                        <button
                          key={rec.ply}
                          type="button"
                          onClick={() => setSelectedReviewPly(rec.ply)}
                          className={`inline-flex items-center gap-1 rounded px-2 py-1 transition ${
                            isSelected
                              ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                          <span>
                            {rec.moveNumber}
                            {rec.color === 'w' ? '.' : '...'}
                            {rec.san}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => stepReviewPly(1)}
                    aria-label="Следующий ход разбора"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {reviewedMove && (
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {reviewedMove.moveNumber}
                        {reviewedMove.color === 'w' ? '.' : '...'}
                        {reviewedMove.san}
                      </span>
                      {reviewedMove.color === playerTurnChar &&
                        reviewedMove.quality && (
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                            qualityBadge(reviewedMove.quality).cls
                          }`}
                        >
                          {qualityBadge(reviewedMove.quality).label}
                        </span>
                      )}
                    </div>
                    {reviewedMove.evalBeforeCp !== undefined &&
                      reviewedMove.evalAfterCp !== undefined && (
                        <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                          Оценка: {formatCp(reviewedMove.evalBeforeCp)} →{' '}
                          {formatCp(reviewedMove.evalAfterCp)}
                          {reviewedMove.bestMoveSan &&
                            (reviewedMove.quality === 'inaccuracy' ||
                              reviewedMove.quality === 'mistake') && (
                              <span className="ml-2 text-[var(--success)]">
                                · Лучший: {reviewedMove.bestMoveSan}
                              </span>
                            )}
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}

            {/* Десктоп-список ходов и разбор */}
            {moveHistory.length > 0 && (
              <div className="mt-3 hidden space-y-1.5 lg:block">
                {moveHistory.map((rec) => {
                  const isSelected =
                    phase === 'review' && selectedReviewPly === rec.ply;
                  const badge =
                    phase === 'review' &&
                    rec.color === playerTurnChar &&
                    rec.quality
                      ? qualityBadge(rec.quality)
                      : null;

                  return (
                    <button
                      key={rec.ply}
                      type="button"
                      disabled={phase !== 'review'}
                      onClick={() => setSelectedReviewPly(rec.ply)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                        isSelected
                          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-[var(--text-muted)]">
                          {rec.moveNumber}
                          {rec.color === 'w' ? '.' : '...'}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {rec.san}
                        </span>
                        {rec.isDeviation && (
                          <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[var(--accent)]">
                            отклонение
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {phase === 'review' &&
                          rec.evalBeforeCp !== undefined &&
                          rec.evalAfterCp !== undefined && (
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              {formatCp(rec.evalBeforeCp)} →{' '}
                              {formatCp(rec.evalAfterCp)}
                            </span>
                          )}
                        {badge && (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ring-1 ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {phase === 'review' &&
              reviewedMove?.color === playerTurnChar &&
              reviewedMove.bestMoveSan &&
              (reviewedMove.quality === 'inaccuracy' ||
                reviewedMove.quality === 'mistake') && (
                <div className="mt-3 hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3.5 py-2.5 text-xs text-[var(--text-muted)] lg:block">
                  Сильнейший ход движка:{' '}
                  <strong className="font-mono text-[var(--success)]">
                    {reviewedMove.bestMoveSan}
                  </strong>{' '}
                  (зелёная стрелка) вместо{' '}
                  <strong className="font-mono text-[var(--danger)]">
                    {reviewedMove.san}
                  </strong>{' '}
                  (красная стрелка).
                </div>
              )}

            {phase === 'review' && (
              <div className="mt-3 flex flex-wrap items-center gap-2 lg:hidden">
                {missedRepertoireIds.length > 0 && (
                  <button
                    type="button"
                    disabled={sentToFsrs}
                    onClick={handleSendMistakesToFsrs}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90 disabled:bg-[var(--success-bg)] disabled:text-[var(--success-contrast)]"
                  >
                    {sentToFsrs ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        В Zero-Echo ({missedRepertoireIds.length})
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        Ошибки в FSRS ({missedRepertoireIds.length})
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={startNewGame}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Сыграть ещё
                </button>
              </div>
            )}
          </section>

          {/* Закреплённая нижняя панель действий на десктопе */}
          <div className="hidden shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:flex">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={startNewGame}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
              >
                <Play className="h-3.5 w-3.5" />
                Новая партия
              </button>
              {phase === 'playing' && moveHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void runPostGameAnalysis(moveHistory, sessionTokenRef.current)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
                >
                  <Flag className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Завершить
                </button>
              )}
              {phase === 'review' && missedRepertoireIds.length > 0 && (
                <button
                  type="button"
                  disabled={sentToFsrs}
                  onClick={handleSendMistakesToFsrs}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90 disabled:bg-[var(--success-bg)] disabled:text-[var(--success-contrast)]"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sentToFsrs
                    ? `В FSRS (${missedRepertoireIds.length})`
                    : `В FSRS (${missedRepertoireIds.length})`}
                </button>
              )}
            </div>

            {phase === 'review' && moveHistory.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => stepReviewPly(-1)}
                  aria-label="Предыдущий ход разбора"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepReviewPly(1)}
                  aria-label="Следующий ход разбора"
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Мобильная шторка настроек спарринга */}
      {mobileSetupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Настройки спарринга"
        >
          <div className="w-full rounded-t-2xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 pb-8 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <h3 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
                Настройки спарринга
              </h3>
              <button
                type="button"
                onClick={() => setMobileSetupOpen(false)}
                aria-label="Закрыть настройки спарринга"
                className="rounded-lg p-1.5 text-[var(--text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                  Стиль соперника
                </div>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-1">
                  <button
                    type="button"
                    onClick={() => setStyle('deviate')}
                    className={`rounded-md py-2 font-semibold ${
                      style === 'deviate'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    С отклонениями
                  </button>
                  <button
                    type="button"
                    onClick={() => setStyle('book_only')}
                    className={`rounded-md py-2 font-semibold ${
                      style === 'book_only'
                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Строго теория
                  </button>
                </div>
              </div>

              {OPENING_FAMILIES.length > 1 && (
                <div>
                  <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                    Дебют и система
                  </div>
                  <div className="space-y-1.5">
                    <select
                      aria-label="Дебют для спарринга (мобильный)"
                      value={activeFamily.id}
                      onChange={(e) => {
                        const nextDecks = getDecksInFamily(e.target.value);
                        if (nextDecks[0]) {
                          setSelectedOpeningId(nextDecks[0].id);
                          setFocus('all');
                        }
                      }}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      {OPENING_FAMILIES.map((family) => (
                        <option key={family.id} value={family.id}>
                          {family.playerColor === 'white' ? '♔' : '♚'} {family.title}
                        </option>
                      ))}
                    </select>

                    {familyDecks.length > 1 && (
                      <select
                        aria-label="Система для спарринга (мобильный)"
                        value={selectedOpeningId}
                        onChange={(e) => {
                          setSelectedOpeningId(e.target.value as OpeningId);
                          setFocus('all');
                        }}
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs text-[var(--text-primary)]"
                      >
                        {familyDecks.map((deck) => (
                          <option key={deck.id} value={deck.id}>
                            {deck.shortTitle}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 font-semibold text-[var(--text-muted)]">
                  Фокус дебюта
                </div>
                <select
                  aria-label="Фильтр веток для спарринга"
                  value={focus}
                  onChange={(e) => setFocus(e.target.value as SparringFocus)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  {focusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-2 text-[var(--text-primary)]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={startFromMoveOne}
                    onChange={(e) => setStartFromMoveOne(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Начинать с 1-го хода
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={instantTheoryCheck}
                    onChange={(e) => setInstantTheoryCheck(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Мгновенная проверка теории
                </label>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileSetupOpen(false);
                  startNewGame();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-2.5 text-xs font-semibold text-[var(--accent-contrast)]"
              >
                <Play className="h-4 w-4" />
                Начать новую партию
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
