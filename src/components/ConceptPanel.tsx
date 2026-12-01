import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  HelpCircle,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { getDeckForBranch } from '../data/openingsRegistry';
import {
  selectNextPlanQuizIndex,
  shufflePlanQuiz,
  type ShuffledPlanQuiz,
} from '../engine/planQuizUtils';
import { MnemonicNoteBox } from './MnemonicNoteBox';
import type {
  DefenseGroup,
  MiddlegamePlan,
  OpeningBranch,
  OpeningDefenseGroup,
  OpeningNode,
  ProgressMap,
  RepertoireTier,
  StudyMode,
  UserProfile,
} from '../types/opening';

export type BoardFeedback =
  | { kind: 'idle' }
  | { kind: 'correct'; san: string }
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
    };

export interface ConceptPanelProps {
  branches: OpeningBranch[];
  activeBranch: OpeningBranch;
  onSelectBranch: (branchId: string) => void;
  mode: StudyMode;
  onToggleMode: (mode: StudyMode) => void;
  currentNode: OpeningNode;
  playedPlyCount: number;
  inspectedPly: number | null;
  onInspectPly: (plyIndex: number | null) => void;
  feedback: BoardFeedback;
  hintLevel: 0 | 1 | 2;
  isBusy: boolean;
  isLineComplete: boolean;
  progress: ProgressMap;
  profile: UserProfile;
  onSaveNote: (nodeId: string, text: string) => void;
  middlegamePlan: MiddlegamePlan | null;
  branchDecisionIds: Record<string, string[]>;
  statsSource: string;
  onHint: () => void;
  onResetLine: () => void;
  onTryAgain: () => void;
  onTrainBranch?: (branchId: string) => void;
  mobilePickerOpen?: boolean;
  onCloseMobilePicker?: () => void;
  defenseGroups?: OpeningDefenseGroup[];
  desktopHeaderSlot?: ReactNode;
}

interface MovePair {
  moveNumber: number;
  white?: { san: string; plyIndex: number };
  black?: { san: string; plyIndex: number };
}

function tierBadgeClass(tier: RepertoireTier): string {
  if (tier === 1) return 'bg-[var(--success-soft)] text-[var(--success)]';
  if (tier === 2) return 'bg-[var(--info-soft)] text-[var(--info)]';
  return 'bg-[var(--accent-soft)] text-[var(--accent)]';
}

function groupMovesIntoPairs(moves: string[]): MovePair[] {
  const pairs: MovePair[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    pairs.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: { san: moves[i], plyIndex: i + 1 },
      black: moves[i + 1] ? { san: moves[i + 1], plyIndex: i + 2 } : undefined,
    });
  }
  return pairs;
}

export function ConceptPanel({
  branches,
  activeBranch,
  onSelectBranch,
  mode,
  onToggleMode,
  currentNode,
  playedPlyCount,
  inspectedPly,
  onInspectPly,
  feedback,
  hintLevel,
  isBusy,
  isLineComplete,
  progress,
  profile,
  onSaveNote,
  middlegamePlan,
  branchDecisionIds,
  statsSource,
  onHint,
  onResetLine,
  onTryAgain,
  onTrainBranch,
  mobilePickerOpen = false,
  onCloseMobilePicker,
  defenseGroups,
  desktopHeaderSlot,
}: ConceptPanelProps) {
  const [groupFilter, setGroupFilter] = useState<'All' | DefenseGroup>('All');
  const resolvedDefenseGroups = useMemo(() => {
    const deckGroups =
      defenseGroups ?? getDeckForBranch(activeBranch.id)?.defenseGroups ?? [];
    return [
      { key: 'All' as const, label: `Все (${branches.length})` },
      ...deckGroups.map((g) => ({
        key: g.id as DefenseGroup,
        label: g.moveHint ?? g.label,
      })),
    ];
  }, [defenseGroups, activeBranch.id, branches.length]);
  const [quizOpenBranchId, setQuizOpenBranchId] = useState<string | null>(null);
  const [quizAnswerByBranch, setQuizAnswerByBranch] = useState<
    Record<string, number>
  >({});
  const [quizSessionByBranch, setQuizSessionByBranch] = useState<
    Record<string, { questionIndex: number; quiz: ShuffledPlanQuiz }>
  >({});

  const movePairs = groupMovesIntoPairs(activeBranch.canonicalMoves);
  const isInspecting = inspectedPly !== null;
  const activeInspectPly = inspectedPly ?? playedPlyCount;

  const showConceptDetails =
    mode === 'learn' ||
    feedback.kind === 'correct' ||
    isLineComplete ||
    (isInspecting && inspectedPly < playedPlyCount);

  const canRequestHint =
    !isBusy &&
    !isInspecting &&
    !isLineComplete &&
    feedback.kind !== 'refutation' &&
    feedback.kind !== 'correct' &&
    feedback.kind !== 'checking' &&
    Boolean(currentNode.expectedMove) &&
    hintLevel < 2;

  const visibleBranches =
    groupFilter === 'All'
      ? branches
      : branches.filter((b) => b.defenseGroup === groupFilter);

  const quizOpen = quizOpenBranchId === activeBranch.id;
  const selectedQuizIdx = quizAnswerByBranch[activeBranch.id];

  const handleStepPly = (dir: -1 | 1) => {
    const nextPly = activeInspectPly + dir;
    if (nextPly < 3 || nextPly > playedPlyCount) return;
    onInspectPly(nextPly === playedPlyCount ? null : nextPly);
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:w-[390px] lg:shrink-0 lg:gap-0 lg:border-l lg:border-[var(--border-subtle)] lg:bg-[var(--bg-surface)] xl:w-[430px]">
      {desktopHeaderSlot && (
        <div className="hidden shrink-0 border-b border-[var(--border-subtle)] p-3 lg:block">
          {desktopHeaderSlot}
        </div>
      )}

      <div className="flex flex-col gap-2.5 lg:min-h-0 lg:flex-1 lg:gap-3 lg:overflow-y-auto lg:p-3.5">
        {/* Выбор ветки и режима — только на десктопе (на мобиле в нижней шторке) */}
        <section className="hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:block">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Ветки репертуара
            </span>
            <span
              title={`Источник частот: ${statsSource === 'lichess-explorer' ? 'Lichess Explorer' : 'базовый пул 1600–2000'}`}
              className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]"
            >
              Пул 1600–2000
            </span>
          </div>

          <div
            role="group"
            aria-label="Режим изучения"
            className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5"
          >
            <button
              type="button"
              onClick={() => onToggleMode('learn')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === 'learn'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Обучение
            </button>
            <button
              type="button"
              onClick={() => onToggleMode('test')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === 'test'
                  ? 'bg-[var(--success-soft)] text-[var(--success)] ring-1 ring-[var(--success-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              Тест
            </button>
          </div>
        </div>

        {/* Фильтр по 2-му ходу чёрных */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {resolvedDefenseGroups.map((group) => {
              const isSelected = groupFilter === group.key;
              return (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => setGroupFilter(group.key)}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium transition ${
                    isSelected
                      ? 'bg-[var(--bg-surface-2)] text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                      : 'bg-[var(--bg-deep)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {group.label}
                </button>
              );
            })}
          </div>

          {onTrainBranch && (
            <button
              type="button"
              onClick={() => onTrainBranch(activeBranch.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] transition hover:bg-[var(--accent-soft)]"
            >
              <Play className="h-3 w-3" />
              Тренировать эту ветку
            </button>
          )}
        </div>

        {/* Компактные карточки веток */}
        <div className="grid max-h-[188px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
          {visibleBranches.map((branch) => {
            const isActive = branch.id === activeBranch.id;
            const ids = branchDecisionIds[branch.id] ?? [];
            const learnedCount = ids.filter(
              (id) => (progress[id]?.attempts ?? 0) > 0 && progress[id]?.status !== 'new'
            ).length;
            const masteryPct =
              ids.length > 0 ? Math.round((learnedCount / ids.length) * 100) : 0;

            return (
              <button
                key={branch.id}
                type="button"
                onClick={() => onSelectBranch(branch.id)}
                className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition ${
                  isActive
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${tierBadgeClass(
                        branch.tier
                      )}`}
                    >
                      Ступень {branch.tier}
                    </span>
                    <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                      {branch.eco}
                    </span>
                    <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                      ~{branch.poolShare}%
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[var(--success)]">
                    {masteryPct}%
                  </span>
                </div>
                <span className="mt-1 text-xs font-semibold leading-snug text-[var(--text-primary)]">
                  {branch.shortName}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Карточка идеи и обратная связь */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 lg:bg-[var(--bg-deep)] lg:p-4">
        <div className="mb-2 hidden flex-wrap items-center justify-between gap-2 lg:flex">
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]">
              {currentNode.branchName}
            </span>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              Ход {currentNode.moveNumber}
            </span>
          </div>

          {isInspecting ? (
            <button
              type="button"
              onClick={() => onInspectPly(null)}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--info-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--info)] ring-1 ring-[var(--info-border)] transition hover:bg-[var(--info-soft)]"
            >
              Вернуться к активному ходу
              <ArrowRight className="h-3 w-3" />
            </button>
          ) : feedback.kind === 'checking' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--info-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--info)] ring-1 ring-[var(--info-border)]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Анализ хода...
            </span>
          ) : feedback.kind === 'refutation' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--danger-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--danger)] ring-1 ring-[var(--danger-border)]">
              <AlertTriangle className="h-3.5 w-3.5" />
              Опровержение
            </span>
          ) : isLineComplete ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)] ring-1 ring-[var(--success-border)]">
              <Sparkles className="h-3.5 w-3.5" />
              Линия пройдена
            </span>
          ) : feedback.kind === 'correct' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)] ring-1 ring-[var(--success-border)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Верно ({feedback.san})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
              {currentNode.turn === (activeBranch.playerColor === 'white' ? 'w' : 'b')
                ? activeBranch.playerColor === 'white'
                  ? 'Ход белых'
                  : 'Ход чёрных'
                : activeBranch.playerColor === 'white'
                  ? 'Ответ чёрных'
                  : 'Ответ белых'}
            </span>
          )}
        </div>

        {/* Оценка движком */}
        {!isInspecting && feedback.kind === 'checking' && (
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-lg border border-[var(--info-border)] bg-[var(--info-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] lg:mb-4">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--info)]" />
            Движок проверяет ход ({feedback.playedSan})...
          </div>
        )}

        {/* Направленная эскалация на хорошей альтернативе */}
        {!isInspecting && feedback.kind === 'good_alt' && (
          <div className="mb-2.5 rounded-lg border border-[var(--info-border)] bg-[var(--info-soft)] px-3 py-2 text-xs text-[var(--text-primary)] lg:mb-4 lg:px-4 lg:py-3">
            <div className="font-semibold text-[var(--info)]">
              {feedback.attemptCount === 1
                ? `Хороший ход (${feedback.playedSan}), без штрафа!`
                : `Снова неплохой ход (${feedback.playedSan}), без штрафа`}
            </div>
            <p className="mt-1 leading-snug text-[var(--text-primary)]">
              {feedback.attemptCount === 1 ? (
                <>
                  Но в репертуаре другая идея:{' '}
                  <strong className="text-[var(--accent)]">
                    «{currentNode.conceptTitle}»
                  </strong>
                  . Найдите ход под неё.
                </>
              ) : (
                <>
                  Подсказка: посмотрите на{' '}
                  <strong className="text-[var(--accent)]">
                    подсвеченную фигуру
                  </strong>{' '}
                  для идеи «{currentNode.conceptTitle}».
                </>
              )}
            </p>
            {feedback.note && (
              <p className="mt-1 hidden text-[11px] leading-relaxed text-[var(--text-muted)] lg:block">
                {feedback.note}
              </p>
            )}
          </div>
        )}

        {/* Опровержение */}
        {!isInspecting && feedback.kind === 'refutation' && (
          <div className="mb-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3 lg:mb-4 lg:p-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)] lg:h-5 lg:w-5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[var(--text-primary)] lg:text-sm">
                  Ошибка:{' '}
                  <span className="font-mono text-[var(--danger)]">
                    {feedback.playedSan}
                  </span>{' '}
                  <span className="text-[var(--text-muted)]">→</span> Ответ:{' '}
                  <span className="font-mono">{feedback.refutationSan}</span>
                </p>
                <p className="mt-1 text-xs leading-snug text-[var(--text-primary)] lg:text-sm">
                  {feedback.reason}
                </p>
                <button
                  type="button"
                  onClick={onTryAgain}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Попробовать снова
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Заголовок, объяснение идеи и личная заметка */}
        {showConceptDetails ? (
          <div>
            <h2 className="font-serif-title text-sm font-semibold tracking-tight text-[var(--text-primary)] lg:text-base">
              {currentNode.conceptTitle ?? activeBranch.name}
            </h2>
            <p className="mt-1 text-xs leading-snug text-[var(--text-muted)] lg:mt-1.5 lg:text-sm lg:leading-relaxed">
              {currentNode.explanation ?? activeBranch.description}
            </p>

            {currentNode.whyNotAlternative && (
              <div className="mt-2.5 hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)] lg:block">
                <span className="font-semibold text-[var(--accent)]">
                  Почему именно этот ход?{' '}
                </span>
                {currentNode.whyNotAlternative}
              </div>
            )}

            {currentNode.turn ===
              (activeBranch.playerColor === 'white' ? 'w' : 'b') &&
              currentNode.expectedMove && (
              <div className="hidden lg:block">
                <MnemonicNoteBox
                  key={currentNode.id}
                  nodeId={currentNode.id}
                  initialText={profile.notes[currentNode.id]?.text ?? ''}
                  onSave={onSaveNote}
                />
              </div>
            )}

            {currentNode.expectedMove && !isLineComplete && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] lg:mt-3">
                <span className="rounded border border-[var(--success-border)] bg-[var(--success-soft)] px-2 py-0.5 font-mono font-semibold text-[var(--success)]">
                  Цель: {currentNode.moveNumber}.{currentNode.turn === 'b' ? '..' : ''} {currentNode.expectedMove.san}
                </span>
                {currentNode.arrows && currentNode.arrows.length > 0 && (
                  <span className="hidden lg:inline">Стрелки плана показаны на доске</span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:p-4">
            <div className="flex items-start gap-2.5">
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" />
              <div>
                <h2 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
                  Проверка памяти — подсказки скрыты
                </h2>
                <p className="mt-1 text-xs leading-snug text-[var(--text-muted)] lg:text-sm">
                  {hintLevel === 0 &&
                    `Найдите сильнейший ход за ${activeBranch.playerColor === 'white' ? 'белых' : 'чёрных'}. Идея и стрелки откроются сразу после ответа.`}
                  {hintLevel === 1 &&
                    'Подсказка 1/2: посмотрите на фигуру на подсвеченной клетке.'}
                  {hintLevel === 2 &&
                    'Подсказка 2/2: сыграйте по зелёной стрелке на доске.'}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* План на миттельшпиль после 10-го хода */}
      {isLineComplete && !isInspecting && middlegamePlan && (
        <section className="rounded-xl border border-[var(--success-border)] bg-[var(--bg-surface)] p-3.5 lg:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-[var(--success)]" />
              <h3 className="font-serif-title text-sm font-bold text-[var(--text-primary)]">
                План: {middlegamePlan.structureName}
              </h3>
            </div>
            <span className="rounded bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
              Прорыв: {middlegamePlan.keyBreak}
            </span>
          </div>

          <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
            {middlegamePlan.whitePlan.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--success)]" />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <p className="mt-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs text-[var(--text-muted)]">
            <strong className="text-[var(--text-primary)]">Контригра чёрных:</strong>{' '}
            {middlegamePlan.blackCounterplay}
          </p>

          <div className="mt-3">
            {!quizOpen ? (
              <button
                type="button"
                onClick={() => {
                  const quizzes = middlegamePlan.planQuizzes?.length
                    ? middlegamePlan.planQuizzes
                    : [middlegamePlan.planQuiz];
                  const prevIdx = quizSessionByBranch[activeBranch.id]?.questionIndex;
                  const nextIdx = selectNextPlanQuizIndex(quizzes.length, prevIdx);
                  const shuffled = shufflePlanQuiz(quizzes[nextIdx]);
                  setQuizSessionByBranch((prev) => ({
                    ...prev,
                    [activeBranch.id]: { questionIndex: nextIdx, quiz: shuffled },
                  }));
                  setQuizAnswerByBranch((prev) => {
                    const copy = { ...prev };
                    delete copy[activeBranch.id];
                    return copy;
                  });
                  setQuizOpenBranchId(activeBranch.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--success-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--success)] ring-1 ring-[var(--success-border)] transition hover:bg-[var(--success-soft)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Проверить понимание плана
              </button>
            ) : (
              (() => {
                const quizzes = middlegamePlan.planQuizzes?.length
                  ? middlegamePlan.planQuizzes
                  : [middlegamePlan.planQuiz];
                const activeQuizSession = quizSessionByBranch[activeBranch.id];
                const displayQuiz = activeQuizSession?.quiz ?? middlegamePlan.planQuiz;
                const displayIdx = activeQuizSession?.questionIndex ?? 0;

                return (
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        {displayQuiz.question}
                      </p>
                      {quizzes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextIdx = selectNextPlanQuizIndex(
                              quizzes.length,
                              displayIdx
                            );
                            const shuffled = shufflePlanQuiz(quizzes[nextIdx]);
                            setQuizSessionByBranch((prev) => ({
                              ...prev,
                              [activeBranch.id]: {
                                questionIndex: nextIdx,
                                quiz: shuffled,
                              },
                            }));
                            setQuizAnswerByBranch((prev) => {
                              const copy = { ...prev };
                              delete copy[activeBranch.id];
                              return copy;
                            });
                          }}
                          className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                        >
                          Другой вопрос ({displayIdx + 1}/{quizzes.length})
                        </button>
                      )}
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {displayQuiz.options.map((opt, idx) => {
                        const isPicked = selectedQuizIdx === idx;
                        const isCorrect = idx === displayQuiz.correctIndex;
                        const answered = selectedQuizIdx !== undefined;

                        return (
                          <div key={idx}>
                            <button
                              type="button"
                              onClick={() =>
                                setQuizAnswerByBranch((prev) => ({
                                  ...prev,
                                  [activeBranch.id]: idx,
                                }))
                              }
                              className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                                !answered
                                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-border)]'
                                  : isCorrect
                                    ? 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)]'
                                    : isPicked
                                      ? 'border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-muted)]/60'
                              }`}
                            >
                              {opt.label}
                            </button>
                            {isPicked && (
                              <p
                                className={`mt-1 px-1 text-[11px] leading-relaxed ${
                                  isCorrect ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                                }`}
                              >
                                {opt.explanation}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </section>
      )}

      {/* Интерактивная лента ходов (на мобиле с кнопками; на десктопе кнопки в закреплённом футере) */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 lg:hidden">
        <div className="mb-2 hidden items-center justify-between lg:flex">
          <span className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
            Прогресс линии
          </span>
          <span className="font-mono text-xs text-[var(--text-muted)]">
            {playedPlyCount}/{activeBranch.canonicalMoves.length} полуходов
          </span>
        </div>

        <div className="flex flex-nowrap items-center gap-x-2 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-2.5 py-2 font-mono text-xs whitespace-nowrap lg:flex-wrap lg:gap-y-1.5 lg:px-3 lg:py-2.5 lg:whitespace-normal">
          {movePairs.map((pair) => {
            const renderMove = (
              item: { san: string; plyIndex: number } | undefined,
              isWhiteMove: boolean
            ) => {
              if (!item) return null;
              const isPlayed = item.plyIndex <= playedPlyCount;
              const canInspect = isPlayed && item.plyIndex >= 3;
              const activePly = inspectedPly ?? playedPlyCount;
              const isSelected = item.plyIndex === activePly;
              const isPlayerMove =
                activeBranch.playerColor === 'white'
                  ? isWhiteMove
                  : !isWhiteMove;
              const hideAnswer =
                mode === 'test' && !isPlayed && isPlayerMove && !isLineComplete;

              if (canInspect) {
                return (
                  <button
                    key={item.plyIndex}
                    type="button"
                    onClick={() =>
                      onInspectPly(
                        item.plyIndex === playedPlyCount ? null : item.plyIndex
                      )
                    }
                    className={`rounded px-1.5 py-0.5 transition ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]'
                    }`}
                  >
                    {item.san}
                  </button>
                );
              }

              return (
                <span key={item.plyIndex} className="rounded px-1.5 py-0.5 text-[var(--text-muted)]/55">
                  {hideAnswer ? '???' : item.san}
                </span>
              );
            };

            return (
              <span key={pair.moveNumber} className="inline-flex items-center gap-1">
                <span className="text-[var(--text-muted)]/60">{pair.moveNumber}.</span>
                {renderMove(pair.white, true)}
                {renderMove(pair.black, false)}
              </span>
            );
          })}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 lg:mt-3.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={activeInspectPly <= 3}
              onClick={() => handleStepPly(-1)}
              aria-label="Предыдущий ход"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={activeInspectPly >= playedPlyCount}
              onClick={() => handleStepPly(1)}
              aria-label="Следующий ход"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-muted)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canRequestHint}
              onClick={onHint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-border)] disabled:cursor-not-allowed disabled:opacity-45 lg:px-3.5 lg:py-2"
            >
              {hintLevel === 0 ? (
                <Lightbulb className="h-3.5 w-3.5 text-[var(--accent)]" />
              ) : (
                <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
              )}
              <span className="lg:hidden">Подсказка</span>
              <span className="hidden lg:inline">
                {hintLevel === 0
                  ? 'Подсказка (клетка)'
                  : hintLevel === 1
                    ? 'Подсказка (стрелка)'
                    : 'Подсказка показана'}
              </span>
            </button>

            <button
              type="button"
              onClick={onResetLine}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] lg:px-3.5 lg:py-2"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="lg:hidden">Сброс</span>
              <span className="hidden lg:inline">Сбросить линию</span>
            </button>
          </div>
        </div>
      </section>

      {/* Мобильная шторка выбора ветки */}
      {mobilePickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Выбор ветки репертуара"
        >
          <div className="flex max-h-[85dvh] w-full flex-col rounded-t-2xl border-t border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 pb-8 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <div>
                <h3 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
                  Ветки репертуара ({branches.length})
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Выберите линию для разбора или тренировки
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseMobilePicker}
                aria-label="Закрыть выбор ветки"
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5">
              {resolvedDefenseGroups.map((group) => (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => setGroupFilter(group.key)}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium ${
                    groupFilter === group.key
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
                      : 'bg-[var(--bg-deep)] text-[var(--text-muted)]'
                  }`}
                >
                  {group.label}
                </button>
              ))}
            </div>

            {onTrainBranch && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobilePicker?.();
                  onTrainBranch(activeBranch.id);
                }}
                className="mb-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-contrast)]"
              >
                <Play className="h-3.5 w-3.5" />
                Тренировать: {activeBranch.shortName}
              </button>
            )}

            <div className="space-y-2 overflow-y-auto pr-1">
              {visibleBranches.map((branch) => {
                const isActive = branch.id === activeBranch.id;
                const ids = branchDecisionIds[branch.id] ?? [];
                const learnedCount = ids.filter(
                  (id) =>
                    (progress[id]?.attempts ?? 0) > 0 &&
                    progress[id]?.status !== 'new'
                ).length;
                const masteryPct =
                  ids.length > 0
                    ? Math.round((learnedCount / ids.length) * 100)
                    : 0;

                return (
                  <button
                    key={branch.id}
                    type="button"
                    onClick={() => {
                      onSelectBranch(branch.id);
                      onCloseMobilePicker?.();
                    }}
                    className={`flex w-full flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                      isActive
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${tierBadgeClass(
                            branch.tier
                          )}`}
                        >
                          Ст.{branch.tier}
                        </span>
                        <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-primary)]">
                          {branch.eco}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--accent)]">
                          ~{branch.poolShare}%
                        </span>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[var(--success)]">
                        {masteryPct}%
                      </span>
                    </div>
                    <span className="mt-1 text-xs font-semibold">
                      {branch.shortName}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Закреплённая нижняя панель действий на десктопе */}
      <div className="hidden shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3 lg:flex">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={activeInspectPly <= 3}
            onClick={() => handleStepPly(-1)}
            aria-label="Предыдущий ход"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={activeInspectPly >= playedPlyCount}
            onClick={() => handleStepPly(1)}
            aria-label="Следующий ход"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canRequestHint}
            onClick={onHint}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-border)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {hintLevel === 0 ? (
              <Lightbulb className="h-3.5 w-3.5 text-[var(--accent)]" />
            ) : (
              <HelpCircle className="h-3.5 w-3.5 text-[var(--accent)]" />
            )}
            <span>
              {hintLevel === 0
                ? 'Подсказка'
                : hintLevel === 1
                  ? 'Стрелка'
                  : 'Показана'}
            </span>
          </button>

          <button
            type="button"
            onClick={onResetLine}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-semibold text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Сброс</span>
          </button>
        </div>
      </div>
    </div>
  );
}
