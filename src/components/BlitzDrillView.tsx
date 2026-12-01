import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { OpeningFamilyFilterBar } from './OpeningFamilyFilterBar';
import {
  getAllColdStartMap,
  getAllDecisionIds,
  getNodeById,
  resolveFilterOpeningIds,
} from '../data/openingsRegistry';
import { safeCreateChess } from '../engine/chessUtils';
import { formatLatencySeconds, playMoveSound } from '../engine/cognitiveEngine';
import { evaluatePlayerMove, getLegalDests } from '../engine/openingGraph';
import { gradeNodeWithFsrs } from '../engine/progressStore';
import type {
  OpeningFilterValue,
  ProgressMap,
  UserProfile,
} from '../types/opening';

export interface BlitzDrillViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onUpdateBlitzBest: (score: number) => void;
  onRecordBlitzRun: (stats: { reviews: number; correct: number }) => void;
  onSwitchToFsrs?: () => void;
  muted: boolean;
}

function buildBlitzPool(
  progress: ProgressMap,
  filter: OpeningFilterValue = { kind: 'all' }
): string[] {
  const scopeIds = resolveFilterOpeningIds(filter);
  const allIds = getAllDecisionIds(scopeIds);
  const coldMap = getAllColdStartMap(scopeIds);
  const seen = allIds.filter((id) => (progress[id]?.attempts ?? 0) > 0);
  const base =
    seen.length >= 6
      ? seen
      : [...allIds].sort(
          (a, b) =>
            (coldMap[b]?.poolShare ?? 0) - (coldMap[a]?.poolShare ?? 0)
        );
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
  onSwitchToFsrs,
  muted,
}: BlitzDrillViewProps) {
  const [openingFilter, setOpeningFilter] = useState<OpeningFilterValue>({
    kind: 'all',
  });
  const [phase, setPhase] = useState<'ready' | 'running' | 'finished'>('ready');
  const [pool, setPool] = useState<string[]>(() =>
    buildBlitzPool(progress, { kind: 'all' })
  );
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

  const coldStartMap = useMemo(
    () => getAllColdStartMap(resolveFilterOpeningIds(openingFilter)),
    [openingFilter]
  );
  const currentNodeId = pool[poolIdx % Math.max(1, pool.length)];
  const currentNode = currentNodeId ? getNodeById(currentNodeId) : undefined;
  const currentCtx = currentNodeId ? coldStartMap[currentNodeId] : undefined;
  const activeColor = currentCtx?.playerColor ?? 'white';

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

    const nextPool = buildBlitzPool(progress, openingFilter);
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
        setPool(buildBlitzPool(progress, openingFilter));
        return 0;
      }
      return next;
    });
    setPaceLeftMs(5000);
    setWrongArrow(null);
    setFlash('none');
    setLocked(false);
    cardShownAtRef.current = Date.now();
  }, [pool.length, progress, openingFilter]);

  const handleMove = useCallback(
    (orig: cg.Key, dest: cg.Key) => {
      if (phase !== 'running' || locked || !currentNode || !currentCtx) return;

      const evalRes = evaluatePlayerMove(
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
    const chess = safeCreateChess(currentCtx.targetFen);
    const expectedTurn = activeColor === 'white' ? 'w' : 'b';
    if (chess.turn() !== expectedTurn) {
      return new Map<cg.Key, cg.Key[]>();
    }
    return getLegalDests(currentCtx.targetFen);
  }, [phase, locked, currentCtx, activeColor]);

  const checkColor = useMemo(() => {
    if (!currentCtx) return false;
    const c = safeCreateChess(currentCtx.targetFen);
    return c.inCheck() ? (c.turn() === 'w' ? 'white' : 'black') : false;
  }, [currentCtx]);

  const avgSpeedMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;
  const accuracyPct =
    attemptCount > 0 ? Math.round((correctCount / attemptCount) * 100) : 100;

  if (phase === 'ready') {
    return (
      <div className="lg:h-full lg:overflow-y-auto lg:px-6 lg:py-8">
        {onSwitchToFsrs && (
          <div className="mb-4 hidden lg:mx-auto lg:flex lg:max-w-2xl">
            <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
              <button
                type="button"
                onClick={onSwitchToFsrs}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
              >
                Умная FSRS
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--info-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--info)] ring-1 ring-[var(--info-border)]">
                <Zap className="h-3.5 w-3.5" />
                Блиц-интуиция (60с)
              </span>
            </div>
          </div>
        )}
        <section className="mx-auto max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif-title text-lg font-bold text-[var(--text-primary)]">
                Блиц-интуиция (60 секунд)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Тренировка мгновенного узнавания структур без подсказок
              </p>
            </div>
          </div>

          {onSwitchToFsrs && (
            <button
              type="button"
              onClick={onSwitchToFsrs}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1 text-xs font-semibold text-[var(--text-muted)] lg:hidden"
            >
              К FSRS
            </button>
          )}
        </div>

        <ul className="mt-4 space-y-2 text-xs text-[var(--text-muted)] sm:text-sm">
          <li>• 60 секунд на серию случайных позиций из активных дебютов</li>
          <li>• 3 жизни — любая ошибка сбрасывает комбо и отнимает сердце</li>
          <li>• Быстрые ответы (&lt; 2.5с) разгоняют множитель очков до x4</li>
        </ul>

        <div className="mt-4">
          <OpeningFamilyFilterBar
            value={openingFilter}
            onChange={setOpeningFilter}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <Trophy className="h-4 w-4 text-[var(--accent)]" />
            <span>
              Ваш рекорд:{' '}
              <strong className="font-mono text-sm text-[var(--accent)]">
                {profile.blitzBestScore}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={startRun}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)] sm:w-auto"
          >
            <Play className="h-4 w-4" />
            Старт (60с)
          </button>
        </div>
        </section>
      </div>
    );
  }

  if (phase === 'finished') {
    return (
      <div className="lg:h-full lg:overflow-y-auto lg:px-6 lg:py-8">
        <section className="mx-auto max-w-2xl rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface)] p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-serif-title text-lg font-bold text-[var(--text-primary)]">
              Забег завершён!
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Личный рекорд:{' '}
              <strong className="font-mono text-[var(--accent)]">
                {Math.max(profile.blitzBestScore, score)}
              </strong>
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Очки</div>
            <div className="mt-1 font-mono text-xl font-bold text-[var(--accent)]">
              {score}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Точность</div>
            <div className="mt-1 font-mono text-xl font-bold text-[var(--success)]">
              {accuracyPct}%
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Скорость</div>
            <div className="mt-1 font-mono text-xl font-bold text-[var(--info)]">
              {formatLatencySeconds(avgSpeedMs)}
            </div>
          </div>
        </div>

        {mistakeIds.length > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3.5">
            <p className="text-xs text-[var(--text-primary)]">
              Допущено ошибок в позициях:{' '}
              <strong className="font-mono text-[var(--danger)]">
                {mistakeIds.length}
              </strong>
              . Отправьте их в FSRS для закрепления.
            </p>
            <button
              type="button"
              disabled={sentToFsrs}
              onClick={handleSendMistakes}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90 disabled:bg-[var(--success-bg)] disabled:text-[var(--success-contrast)]"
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

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {onSwitchToFsrs && (
            <button
              type="button"
              onClick={onSwitchToFsrs}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] lg:hidden"
            >
              К FSRS
            </button>
          )}
          <button
            type="button"
            onClick={startRun}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
          >
            <RotateCcw className="h-4 w-4" />
            Ещё раз
          </button>
        </div>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:flex-row lg:gap-0 lg:overflow-hidden">
      {/* Мобильный 1-строчный HUD блица (до lg) */}
      <div className="flex flex-col gap-1.5 lg:hidden">
        <div className="flex h-9 items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5">
          <div className="flex items-center gap-2.5 font-mono text-xs">
            <span className="inline-flex items-center gap-1 font-bold text-[var(--accent)]">
              <Timer className="h-3.5 w-3.5" />
              {Math.ceil(timeLeftMs / 1000)}с
            </span>
            <span className="flex items-center gap-0.5">
              {[0, 1, 2].map((i) => (
                <Heart
                  key={i}
                  className={`h-3.5 w-3.5 ${
                    i < lives
                      ? 'fill-[var(--danger)] text-[var(--danger)]'
                      : 'text-[var(--text-muted)]/30'
                  }`}
                />
              ))}
            </span>
            <span className="text-[var(--info)]">x{combo}</span>
            <span className="text-[var(--text-primary)]">
              Счёт: <strong>{score}</strong>
            </span>
          </div>

          {onSwitchToFsrs && (
            <button
              type="button"
              onClick={onSwitchToFsrs}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]"
            >
              Стоп
            </button>
          )}
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
          <div
            className="h-full rounded-full bg-[var(--info)] transition-all duration-75"
            style={{ width: `${Math.round((paceLeftMs / 5000) * 100)}%` }}
          />
        </div>
      </div>

      <div className="desktop-board-stage lg:flex lg:h-full lg:min-w-0 lg:flex-1 lg:flex-col lg:items-center lg:justify-center lg:px-4 lg:py-2.5">
        <div className="desktop-board-slot mx-auto w-[min(100%,calc(100dvh-260px))] min-w-[240px] lg:mx-0 lg:flex lg:w-auto lg:max-w-none lg:flex-col lg:gap-1.5">
          <div className="hidden h-8 items-center justify-between px-1 text-xs lg:flex">
            <span className="font-semibold text-[var(--text-primary)]">
              {activeColor === 'white' ? '♔ Ход белых' : '♚ Ход чёрных'} · Ход{' '}
              <span className="font-mono">{currentCtx?.moveNumber}</span>
            </span>
            <span className="font-mono text-[11px] text-[var(--info)]">
              Комбо x{combo} · Счёт {score}
            </span>
          </div>
          <div
            className={`rounded-xl border p-1.5 transition-colors sm:p-2 lg:rounded-md lg:p-0 ${
              flash === 'green'
                ? 'border-[var(--success)] bg-[var(--success-soft)] lg:ring-2 lg:ring-[var(--success)]'
                : flash === 'red'
                  ? 'border-[var(--danger)] bg-[var(--danger-soft)] lg:ring-2 lg:ring-[var(--danger)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:border-0 lg:bg-transparent'
            }`}
          >
            {currentCtx && (
              <ChessBoard
                fen={currentCtx.targetFen}
                orientation={activeColor}
                playerColor={activeColor}
                interactive={dests.size > 0}
                turnColor={activeColor}
                movableColor={dests.size > 0 ? activeColor : undefined}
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
          <p className="mt-2 text-center text-xs text-[var(--text-muted)] lg:hidden">
            <span className="mr-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
              {activeColor === 'white' ? '♔ Белыми' : '♚ Чёрными'}
            </span>
            Ход{' '}
            <span className="font-mono text-[var(--text-primary)]">{currentCtx?.moveNumber}</span> ·
            Сыграйте лучший ход!
          </p>
        </div>
      </div>

      <aside className="hidden h-full w-[390px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex xl:w-[430px]">
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[var(--info)]" />
            <span className="text-xs font-bold text-[var(--text-primary)]">
              Блиц-интуиция (60с)
            </span>
          </div>
          {onSwitchToFsrs && (
            <button
              type="button"
              onClick={onSwitchToFsrs}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2.5 py-1 text-xs font-semibold text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
            >
              Стоп · К FSRS
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 font-mono text-2xl font-bold text-[var(--accent)]">
              <Timer className="h-5 w-5" />
              {Math.ceil(timeLeftMs / 1000)}с
            </div>

            <div className="flex items-center gap-1.5">
              {[0, 1, 2].map((i) => (
                <Heart
                  key={i}
                  className={`h-5 w-5 transition ${
                    i < lives
                      ? 'fill-[var(--danger)] text-[var(--danger)]'
                      : 'text-[var(--text-muted)]/30'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Шкала темпа 5с на ход */}
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-[11px] text-[var(--text-muted)]">
              <span>Темп хода</span>
              <span className="font-mono text-[var(--accent)]">Комбо x{combo}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--info)] transition-all duration-75"
                style={{ width: `${Math.round((paceLeftMs / 5000) * 100)}%` }}
              />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Счёт</div>
              <div className="mt-0.5 font-mono text-xl font-bold text-[var(--text-primary)]">
                {score}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Верно</div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xl font-bold text-[var(--success)]">
                <Flame className="h-4 w-4 text-[var(--accent)]" />
                {correctCount}
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs text-[var(--text-muted)]">
            {activeColor === 'white' ? '♔ Ход белых' : '♚ Ход чёрных'} · Ход{' '}
            <span className="font-mono">{currentCtx?.moveNumber}</span> ·
            Сыграйте лучший ход максимально быстро!
          </p>
        </div>
      </aside>
    </div>
  );
}
