import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Flag,
  Play,
  RotateCcw,
  Send,
  Swords,
} from 'lucide-react';
import { Rating } from 'ts-fsrs';
import { ChessBoard } from './ChessBoard';
import { QG_NODES, QG_ROOT_FEN } from '../data/queensGambitRepertoire';
import { playMoveSound } from '../engine/cognitiveEngine';
import { getLegalDests, normalizeFen, toUci } from '../engine/openingGraph';
import { gradeNodeWithFsrs } from '../engine/progressStore';
import {
  classifyWhiteMove,
  type MoveQuality,
  type SparringFocus,
  type SparringMoveRecord,
} from '../engine/sparringEngine';
import {
  stockfishEngine,
  type EngineStatus,
} from '../engine/stockfishWorker';
import type { ProgressMap } from '../types/opening';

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
      cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
    };
  }
  if (quality === 'excellent') {
    return {
      label: 'Отличный ход',
      cls: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
    };
  }
  if (quality === 'inaccuracy') {
    return {
      label: 'Неточность',
      cls: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
    };
  }
  return {
    label: 'Ошибка',
    cls: 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
  };
}

export function SparringView({
  progress,
  onProgressChange,
  onGameReviewed,
  muted,
}: SparringViewProps) {
  const [style, setStyle] = useState<'deviate' | 'book_only'>('deviate');
  const [focus, setFocus] = useState<SparringFocus>('all');
  const [startFromMoveOne, setStartFromMoveOne] = useState<boolean>(true);
  const [instantTheoryCheck, setInstantTheoryCheck] = useState<boolean>(false);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>(() =>
    stockfishEngine.getStatus()
  );

  const [fen, setFen] = useState<string>(() => new Chess().fen());
  const [lastMove, setLastMove] = useState<[cg.Key, cg.Key] | undefined>(
    undefined
  );
  const [moveHistory, setMoveHistory] = useState<SparringMoveRecord[]>([]);
  const [inTheory, setInTheory] = useState<boolean>(true);
  const [opponentDeviated, setOpponentDeviated] = useState<boolean>(false);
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
      const whiteMoves = records.filter((r) => r.color === 'w' && r.moveNumber >= 3);
      if (whiteMoves.length === 0) {
        setPhase('review');
        setSelectedReviewPly(records.length > 0 ? records.length : null);
        return;
      }

      setPhase('analyzing');
      setAnalysisProgress({ done: 0, total: whiteMoves.length });

      const updated = [...records];
      let done = 0;

      for (let i = 0; i < updated.length; i += 1) {
        if (sessionTokenRef.current !== token) return;
        const rec = updated[i];
        if (rec.color !== 'w' || rec.moveNumber < 3) continue;

        const evalBefore = await stockfishEngine.evaluatePosition(
          rec.fenBefore,
          10
        );
        const evalAfter = await stockfishEngine.evaluatePosition(
          rec.fenAfter,
          10
        );
        if (sessionTokenRef.current !== token) return;

        const cpLoss = Math.max(0, evalBefore.scoreCp - evalAfter.scoreCp);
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
        setAnalysisProgress({ done, total: whiteMoves.length });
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
    [onGameReviewed]
  );

  const playBlackTurn = useCallback(
    async (
      currentFen: string,
      currentHistory: SparringMoveRecord[],
      currentlyInTheory: boolean,
      alreadyDeviated: boolean,
      devMoveNum: number | null,
      token: number
    ) => {
      const chess = new Chess(currentFen);
      if (chess.isGameOver()) {
        void runPostGameAnalysis(currentHistory, token);
        return;
      }

      setIsThinking(true);
      const reply = await stockfishEngine.getOpponentMove(currentFen, style, {
        progress,
        focus,
        alreadyDeviated,
        deviationProbability: 0.35,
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
        const nextIsTheory = currentlyInTheory && reply.isBook;
        const nextDeviated = alreadyDeviated || reply.isDeviation;
        const nextDevMove =
          devMoveNum ?? (reply.isDeviation ? moveChess.moveNumber() : null);

        const newRecord: SparringMoveRecord = {
          ply: currentHistory.length + 1,
          moveNumber: moveChess.moveNumber(),
          color: 'b',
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
        setInTheory(nextIsTheory);
        setOpponentDeviated(nextDeviated);
        setDeviationMoveNumber(nextDevMove);
        setIsThinking(false);
        playMoveSound(moveRes.captured ? 'capture' : 'move', mutedRef.current);

        if (moveChess.isGameOver()) {
          void runPostGameAnalysis(nextHistory, token);
        }
      }, 280);
      timersRef.current.push(timerId);
    },
    [style, progress, focus, runPostGameAnalysis]
  );

  const startNewGame = useCallback(() => {
    clearTimers();
    sessionTokenRef.current += 1;
    const token = sessionTokenRef.current;

    setPhase('playing');
    setSelectedReviewPly(null);
    setTheoryWarning(null);
    setSentToFsrs(false);
    setOpponentDeviated(false);
    setDeviationMoveNumber(null);
    setInTheory(true);

    if (startFromMoveOne) {
      const startFen = new Chess().fen();
      setFen(startFen);
      setLastMove(undefined);
      setMoveHistory([]);
      setIsThinking(false);
    } else {
      const seedChess = new Chess();
      const seedMoves = ['d4', 'd5', 'c4'];
      const seedRecords: SparringMoveRecord[] = [];
      for (const san of seedMoves) {
        const before = seedChess.fen();
        const m = seedChess.move(san);
        seedRecords.push({
          ply: seedRecords.length + 1,
          moveNumber: seedChess.moveNumber(),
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
      setFen(QG_ROOT_FEN);
      setLastMove(['c2', 'c4']);
      setMoveHistory(seedRecords);
      void playBlackTurn(QG_ROOT_FEN, seedRecords, true, false, null, token);
    }
  }, [clearTimers, startFromMoveOne, playBlackTurn]);

  const handleWhiteMove = useCallback(
    (orig: cg.Key, dest: cg.Key) => {
      if (phase !== 'playing' || isThinking) return;
      const chess = new Chess(fen);
      if (chess.turn() !== 'w') return;

      const moveNum = chess.moveNumber();
      let played;
      try {
        played = chess.move({ from: orig, to: dest, promotion: 'q' });
      } catch {
        return;
      }
      if (!played) return;

      const nextFen = chess.fen();
      const node = QG_NODES[normalizeFen(fen)];
      const expectedSan = node?.expectedMove?.san;
      const isBookMove =
        inTheory &&
        (moveNum <= 2
          ? (moveNum === 1 && played.san === 'd4') ||
            (moveNum === 2 && played.san === 'c4')
          : Boolean(expectedSan && played.san === expectedSan));

      const missedNodeId =
        inTheory && expectedSan && played.san !== expectedSan
          ? node.id
          : undefined;

      if (instantTheoryCheck && missedNodeId && expectedSan) {
        setTheoryWarning(
          `Отклонение от теории: в репертуаре здесь рекомендуется ${expectedSan}.`
        );
      } else {
        setTheoryWarning(null);
      }

      const record: SparringMoveRecord = {
        ply: moveHistory.length + 1,
        moveNumber: moveNum,
        color: 'w',
        san: played.san,
        uci: toUci(played),
        from: played.from,
        to: played.to,
        fenBefore: fen,
        fenAfter: nextFen,
        isBook: isBookMove,
        isDeviation: !isBookMove,
        missedNodeId,
      };

      const nextHistory = [...moveHistory, record];
      const nextInTheory = inTheory && isBookMove;

      setFen(nextFen);
      setLastMove([orig, dest]);
      setMoveHistory(nextHistory);
      setInTheory(nextInTheory);
      playMoveSound(played.captured ? 'capture' : 'move', mutedRef.current);

      const reachedEnd =
        chess.isGameOver() ||
        moveNum >= 12 ||
        (!opponentDeviated && moveNum >= 10) ||
        (opponentDeviated &&
          deviationMoveNumber !== null &&
          moveNum >= Math.min(12, deviationMoveNumber + 2));

      if (reachedEnd) {
        void runPostGameAnalysis(nextHistory, sessionTokenRef.current);
        return;
      }

      void playBlackTurn(
        nextFen,
        nextHistory,
        nextInTheory,
        opponentDeviated,
        deviationMoveNumber,
        sessionTokenRef.current
      );
    },
    [
      phase,
      isThinking,
      fen,
      inTheory,
      instantTheoryCheck,
      moveHistory,
      opponentDeviated,
      deviationMoveNumber,
      runPostGameAnalysis,
      playBlackTurn,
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
    const chess = new Chess(fen);
    if (chess.turn() !== 'w') return new Map<cg.Key, cg.Key[]>();
    return getLegalDests(fen);
  }, [phase, isThinking, fen]);

  const turnColor: cg.Color = useMemo(
    () => (new Chess(displayedFen).turn() === 'w' ? 'white' : 'black'),
    [displayedFen]
  );

  const checkColor = useMemo(() => {
    const chess = new Chess(displayedFen);
    if (!chess.inCheck()) return false;
    return chess.turn() === 'w' ? 'white' : 'black';
  }, [displayedFen]);

  const autoShapes = useMemo<DrawShape[]>(() => {
    if (phase !== 'review' || !reviewedMove || reviewedMove.color !== 'w') {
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
  }, [phase, reviewedMove]);

  return (
    <div className="flex flex-col gap-5">
      {/* Панель настроек спарринга */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 shadow-lg shadow-black/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStyle('deviate')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                style === 'deviate'
                  ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                  : 'border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              Реальная партия (с отклонениями)
            </button>
            <button
              type="button"
              onClick={() => setStyle('book_only')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                style === 'book_only'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              Строго по теории
            </button>

            <select
              aria-label="Фильтр веток для спарринга"
              value={focus}
              onChange={(e) => setFocus(e.target.value as SparringFocus)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-500/50 focus:outline-none"
            >
              {FOCUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startNewGame}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
              >
                <Flag className="h-3.5 w-3.5" />
                Завершить и разобрать
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={startFromMoveOne}
              onChange={(e) => setStartFromMoveOne(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500/40"
            />
            Начинать с 1-го хода
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={instantTheoryCheck}
              onChange={(e) => setInstantTheoryCheck(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500/40"
            />
            Мгновенная проверка теории
          </label>
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
            <Cpu className="h-3.5 w-3.5 text-sky-400" />
            {engineStatus === 'ready'
              ? 'Stockfish 19 (локальный Worker)'
              : engineStatus === 'initializing'
                ? 'Загрузка Stockfish...'
                : 'Резервный движок'}
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,540px)_1fr] lg:gap-8">
        {/* Доска */}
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
              onMove={handleWhiteMove}
            />

            <div className="mt-2.5 flex items-center justify-between px-1 text-xs text-slate-400">
              <span>
                {phase === 'review'
                  ? 'Режим разбора партии'
                  : isThinking
                    ? 'Соперник думает...'
                    : 'Ваш ход за белых'}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                Ходов в партии: {Math.ceil(moveHistory.length / 2)}
              </span>
            </div>
          </div>
        </div>

        {/* Правая панель спарринга / разбора */}
        <div className="flex flex-col gap-4">
          <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-lg shadow-black/20">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  {phase === 'review'
                    ? 'Разбор партии (Stockfish)'
                    : phase === 'analyzing'
                      ? 'Анализ партии...'
                      : 'Статус партии'}
                </h2>
              </div>

              {phase === 'playing' &&
                (opponentDeviated ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/35">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Соперник ушёл с теории!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/35">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    В теории
                  </span>
                ))}
            </div>

            {phase === 'playing' && (
              <p className="text-sm leading-relaxed text-slate-300">
                {opponentDeviated
                  ? 'Соперник отклонился от основных линий ферзевого гамбита. Оцените позицию и накажите за неточность самостоятельно!'
                  : 'Сыграйте партию по памяти без подсказок. Если соперник уйдёт в сторону, перехватите инициативу.'}
              </p>
            )}

            {theoryWarning && phase === 'playing' && (
              <div className="mt-3 rounded-lg border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
                {theoryWarning}
              </div>
            )}

            {phase === 'analyzing' && (
              <div className="mt-2 space-y-2">
                <div className="flex items-center gap-2 text-xs text-sky-300">
                  <Activity className="h-4 w-4 animate-pulse" />
                  <span>
                    Оцениваем ходы белых ({analysisProgress.done}/
                    {analysisProgress.total})...
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-400 transition-all duration-200"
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

            {/* Список ходов и разбор */}
            {moveHistory.length > 0 && (
              <div className="mt-4 max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {moveHistory.map((rec) => {
                  const isSelected =
                    phase === 'review' && selectedReviewPly === rec.ply;
                  const badge =
                    phase === 'review' && rec.color === 'w' && rec.quality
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
                          ? 'border-amber-500/60 bg-amber-500/10 text-slate-100'
                          : 'border-slate-800/80 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-slate-500">
                          {rec.moveNumber}
                          {rec.color === 'w' ? '.' : '...'}
                        </span>
                        <span className="font-semibold text-slate-100">
                          {rec.san}
                        </span>
                        {rec.isDeviation && rec.color === 'b' && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-sans text-[10px] font-medium text-amber-300">
                            отклонение
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {phase === 'review' &&
                          rec.evalBeforeCp !== undefined &&
                          rec.evalAfterCp !== undefined && (
                            <span className="font-mono text-[11px] text-slate-400">
                              {formatCp(rec.evalBeforeCp)} →{' '}
                              {formatCp(rec.evalAfterCp)}
                            </span>
                          )}
                        {badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${badge.cls}`}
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
              reviewedMove?.color === 'w' &&
              reviewedMove.bestMoveSan &&
              (reviewedMove.quality === 'inaccuracy' ||
                reviewedMove.quality === 'mistake') && (
                <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300">
                  Сильнейший ход движка:{' '}
                  <strong className="font-mono text-emerald-300">
                    {reviewedMove.bestMoveSan}
                  </strong>{' '}
                  (зелёная стрелка) вместо{' '}
                  <strong className="font-mono text-rose-300">
                    {reviewedMove.san}
                  </strong>{' '}
                  (красная стрелка).
                </div>
              )}

            {phase === 'review' && (
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {missedRepertoireIds.length > 0 && (
                  <button
                    type="button"
                    disabled={sentToFsrs}
                    onClick={handleSendMistakesToFsrs}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/90 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:bg-emerald-600/80"
                  >
                    {sentToFsrs ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Отправлено в Zero-Echo ({missedRepertoireIds.length})
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        Отправить ошибки в повторение (FSRS)
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={startNewGame}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Сыграть ещё
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
