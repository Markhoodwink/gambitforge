import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type * as cg from 'chessground/types';
import {
  CheckCircle2,
  Flame,
  Heart,
  Play,
  RotateCcw,
  Send,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import { Rating } from 'ts-fsrs';
import { ChessBoard } from './ChessBoard';
import {
  QG_ALL_DECISION_IDS,
  QG_COLD_START_MAP,
  QG_NODES,
} from '../data/queensGambitRepertoire';
import { formatLatencySeconds, playMoveSound } from '../engine/cognitiveEngine';
import { evaluateWhiteMove, getLegalDests } from '../engine/openingGraph';
import { gradeNodeWithFsrs } from '../engine/progressStore';
import type { ProgressMap, UserProfile } from '../types/opening';

export interface BlitzDrillViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onUpdateBlitzBest: (score: number) => void;
  onRecordBlitzRun: (stats: { reviews: number; correct: number }) => void;
  muted: boolean;
}

function buildBlitzPool(progress: ProgressMap): string[] {
  const seen = QG_ALL_DECISION_IDS.filter(
    (id) => (progress[id]?.attempts ?? 0) > 0
  );
  const base =
    seen.length >= 6
      ? seen
      : [...QG_ALL_DECISION_IDS].sort(
          (a, b) =>
            (QG_COLD_START_MAP[b]?.poolShare ?? 0) -
            (QG_COLD_START_MAP[a]?.poolShare ?? 0)
        );
  // Shuffle Fisher-Yates
  const arr = [...base];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function BlitzDrillView({
  progress,
  onProgressChange,
  profile,
  onUpdateBlitzBest,
  onRecordBlitzRun,
  muted,
}: BlitzDrillViewProps) {
  const [phase, setPhase] = useState<'ready' | 'running' | 'finished'>('ready');
  const [pool, setPool] = useState<string[]>(() => buildBlitzPool(progress));
  const [poolIdx, setPoolIdx] = useState<number>(0);

  const [timeLeftMs, setTimeLeftMs] = useState<number>(60000);
  const [paceLeftMs, setPaceLeftMs] = useState<number>(5000);
  const [lives, setLives] = useState<number>(3);
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(1);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [attemptCount, setAttemptCount] = useState<number>(0);
  const [latencies, setLatencies] = useState<number[]>([]);
  const [mistakeIds, setMistakeIds] = useState<string[]>([]);
  const [sentToFsrs, setSentToFsrs] = useState<boolean>(false);

  const [flash, setFlash] = useState<'none' | 'green' | 'red'>('none');
  const [wrongArrow, setWrongArrow] = useState<DrawShape | null>(null);
  const [locked, setLocked] = useState<boolean>(false);

  const cardShownAtRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);
  const mutedRef = useRef<boolean>(muted);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
    };
  }, []);

  const currentNodeId = pool[poolIdx % pool.length];
  const currentNode = currentNodeId ? QG_NODES[currentNodeId] : undefined;
  const currentCtx = currentNodeId ? QG_COLD_START_MAP[currentNodeId] : undefined;

  const finishRun = useCallback(
    (finalScore: number, totalAttempts: number, totalCorrect: number) => {
      setPhase('finished');
      setLocked(false);
      onUpdateBlitzBest(finalScore);
      onRecordBlitzRun({ reviews: totalAttempts, correct: totalCorrect });
    },
    [onUpdateBlitzBest, onRecordBlitzRun]
  );

  // Global 60s timer + 5s pace bar
  useEffect(() => {
    if (phase !== 'running') return;
    lastTickRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const dt = now - lastTickRef.current;
      lastTickRef.current = now;

      setTimeLeftMs((prev) => {
        const next = Math.max(0, prev - dt);
        if (next === 0) {
          finishRun(score, attemptCount, correctCount);
        }
        return next;
      });

      if (!locked) {
        setPaceLeftMs((prev) => Math.max(0, prev - dt));
      }
    }, 80);

    return () => window.clearInterval(interval);
  }, [phase, locked, score, attemptCount, correctCount, finishRun]);

  const startRun = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];

    const nextPool = buildBlitzPool(progress);
    setPool(nextPool);
    setPoolIdx(0);
    setTimeLeftMs(60000);
    setPaceLeftMs(5000);
    setLives(3);
    setScore(0);
    setCombo(1);
    setCorrectCount(0);
    setAttemptCount(0);
    setLatencies([]);
    setMistakeIds([]);
    setSentToFsrs(false);
    setFlash('none');
    setWrongArrow(null);
    setLocked(false);
    setPhase('running');
    cardShownAtRef.current = Date.now();
  };

  const advanceCard = useCallback(() => {
    setPoolIdx((idx) => {
      const next = idx + 1;
      if (next >= pool.length) {
        setPool(buildBlitzPool(progress));
        return 0;
      }
      return next;
    });
    setPaceLeftMs(5000);
    setWrongArrow(null);
    setFlash('none');
    setLocked(false);
    cardShownAtRef.current = Date.now();
  }, [pool.length, progress]);

  const handleMove = useCallback(
    (orig: cg.Key, dest: cg.Key) => {
      if (phase !== 'running' || locked || !currentNode || !currentCtx) return;

      const evalRes = evaluateWhiteMove(
        currentNode,
        currentCtx.targetFen,
        orig,
        dest
      );
      if (evalRes.kind === 'illegal') return;

      const latencyMs = Math.max(100, Date.now() - cardShownAtRef.current);
      const nextAttempts = attemptCount + 1;
      setAttemptCount(nextAttempts);
      setLatencies((prev) => [...prev, latencyMs]);

      if (evalRes.kind === 'expected') {
        const nextCombo = latencyMs < 2500 ? Math.min(4, combo + 1) : 1;
        const gained = 10 * nextCombo;
        const nextScore = score + gained;
        const nextCorrect = correctCount + 1;

        setCombo(nextCombo);
        setScore(nextScore);
        setCorrectCount(nextCorrect);
        setFlash('green');
        playMoveSound('success', mutedRef.current);

        // Instant transition after crisp flash
        const t = window.setTimeout(() => {
          advanceCard();
        }, 120);
        timersRef.current.push(t);
        return;
      }

      // Wrong move: 600ms red arrow, -1 life, reset combo
      const nextLives = lives - 1;
      setLives(nextLives);
      setCombo(1);
      setFlash('red');
      setLocked(true);
      setMistakeIds((prev) =>
        prev.includes(currentNode.id) ? prev : [...prev, currentNode.id]
      );
      playMoveSound('error', mutedRef.current);

      if (currentNode.expectedMove) {
        setWrongArrow({
          orig: currentNode.expectedMove.uci.slice(0, 2) as cg.Key,
          dest: currentNode.expectedMove.uci.slice(2, 4) as cg.Key,
          brush: 'red',
        });
      }

      const t = window.setTimeout(() => {
        if (nextLives <= 0) {
          finishRun(score, nextAttempts, correctCount);
        } else {
          advanceCard();
        }
      }, 600);
      timersRef.current.push(t);
    },
    [
      phase,
      locked,
      currentNode,
      currentCtx,
      attemptCount,
      combo,
      score,
      correctCount,
      lives,
      advanceCard,
      finishRun,
    ]
  );

  const handleSendMistakes = () => {
    let next = progress;
    for (const id of mistakeIds) {
      next = gradeNodeWithFsrs(next, id, Rating.Again, null).nextProgress;
    }
    onProgressChange(next);
    setSentToFsrs(true);
  };

  const dests = useMemo(() => {
    if (phase !== 'running' || locked || !currentCtx) {
      return new Map<cg.Key, cg.Key[]>();
    }
    return getLegalDests(currentCtx.targetFen);
  }, [phase, locked, currentCtx]);

  const checkColor = useMemo(() => {
    if (!currentCtx) return false;
    const c = new Chess(currentCtx.targetFen);
    return c.inCheck() ? 'white' : false;
  }, [currentCtx]);

  const avgSpeedMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;
  const accuracyPct =
    attemptCount > 0 ? Math.round((correctCount / attemptCount) * 100) : 100;

  if (phase === 'ready') {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl shadow-black/40 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/35">
            <Zap className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-100">
              Блиц-интуиция (60 секунд)
            </h2>
            <p className="text-xs text-slate-400">
              Тренировка мгновенного узнавания структур без подсказок
            </p>
          </div>
        </div>

        <ul className="mt-5 space-y-2 text-sm text-slate-300">
          <li>• 60 секунд на серию случайных позиций из ферзевого гамбита</li>
          <li>• 3 жизни — любая ошибка сбрасывает комбо и отнимает сердце</li>
          <li>• Быстрые ответы (&lt; 2.5с) разгоняют множитель очков до x4</li>
        </ul>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span>
              Ваш рекорд:{' '}
              <strong className="font-mono text-sm text-amber-300">
                {profile.blitzBestScore}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={startRun}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            <Play className="h-4 w-4" />
            Старт (60с)
          </button>
        </div>
      </section>
    );
  }

  if (phase === 'finished') {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-amber-500/30 bg-slate-900/80 p-6 shadow-2xl shadow-black/40 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/35">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-100">
              Забег завершён!
            </h2>
            <p className="text-xs text-slate-400">
              Личный рекорд: <strong className="font-mono text-amber-300">{Math.max(profile.blitzBestScore, score)}</strong>
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-xs text-slate-400">Очки</div>
            <div className="mt-1 font-mono text-2xl font-bold text-amber-300">
              {score}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-xs text-slate-400">Точность</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
              {accuracyPct}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="text-xs text-slate-400">Средняя скорость</div>
            <div className="mt-1 font-mono text-2xl font-bold text-sky-300">
              {formatLatencySeconds(avgSpeedMs)} / ход
            </div>
          </div>
        </div>

        {mistakeIds.length > 0 && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-950/25 p-4">
            <p className="text-xs text-rose-200">
              Допущено ошибок в позициях: <strong>{mistakeIds.length}</strong>.
              Отправьте их в буфер повторения FSRS, чтобы закрепить интуицию.
            </p>
            <button
              type="button"
              disabled={sentToFsrs}
              onClick={handleSendMistakes}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:bg-emerald-600/80"
            >
              {sentToFsrs ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Отправлено в FSRS ({mistakeIds.length})
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Отправить ошибки блица в FSRS
                </>
              )}
            </button>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={startRun}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            <RotateCcw className="h-4 w-4" />
            Ещё раз
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,540px)_1fr] lg:gap-8">
      <div className="mx-auto w-full max-w-[540px]">
        <div
          className={`rounded-xl border p-2.5 shadow-2xl shadow-black/40 transition-colors sm:p-3 ${
            flash === 'green'
              ? 'border-emerald-400 bg-emerald-950/30'
              : flash === 'red'
                ? 'border-rose-500 bg-rose-950/30'
                : 'border-slate-800/90 bg-slate-900/60'
          }`}
        >
          {currentCtx && (
            <ChessBoard
              fen={currentCtx.targetFen}
              orientation="white"
              turnColor="white"
              movableColor={dests.size > 0 ? 'white' : undefined}
              dests={dests}
              lastMove={[
                currentCtx.blackMoveFrom as cg.Key,
                currentCtx.blackMoveTo as cg.Key,
              ]}
              check={checkColor}
              autoShapes={wrongArrow ? [wrongArrow] : []}
              onMove={handleMove}
            />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-lg shadow-black/20">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 font-mono text-2xl font-bold text-amber-300">
              <Timer className="h-5 w-5" />
              {Math.ceil(timeLeftMs / 1000)}с
            </div>

            <div className="flex items-center gap-1.5">
              {[0, 1, 2].map((i) => (
                <Heart
                  key={i}
                  className={`h-5 w-5 transition ${
                    i < lives
                      ? 'fill-rose-500 text-rose-500'
                      : 'text-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Шкала темпа 5с на ход */}
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-[11px] text-slate-400">
              <span>Темп хода</span>
              <span className="font-mono text-amber-300">Комбо x{combo}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-75"
                style={{ width: `${Math.round((paceLeftMs / 5000) * 100)}%` }}
              />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[11px] text-slate-400">Счёт</div>
              <div className="mt-0.5 font-mono text-xl font-bold text-slate-100">
                {score}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[11px] text-slate-400">Верно</div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xl font-bold text-emerald-300">
                <Flame className="h-4 w-4 text-amber-400" />
                {correctCount}
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs text-slate-400">
            Ход {currentCtx?.moveNumber} · Сыграйте лучший ход белых максимально
            быстро!
          </p>
        </section>
      </div>
    </div>
  );
}
