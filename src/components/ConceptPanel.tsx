import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Eye,
  HelpCircle,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import { MnemonicNoteBox } from './MnemonicNoteBox';
import type {
  DefenseGroup,
  MiddlegamePlan,
  OpeningBranch,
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
}

interface MovePair {
  moveNumber: number;
  white?: { san: string; plyIndex: number };
  black?: { san: string; plyIndex: number };
}

const DEFENSE_GROUPS: Array<{ key: 'All' | DefenseGroup; label: string }> = [
  { key: 'All', label: 'Все (14)' },
  { key: 'e6', label: '2... e6' },
  { key: 'c6', label: '2... c6' },
  { key: 'dxc4', label: '2... dxc4' },
  { key: 'other', label: 'Редкие и гамбиты' },
];

function tierBadgeClass(tier: RepertoireTier): string {
  if (tier === 1) return 'bg-emerald-500/15 text-emerald-300';
  if (tier === 2) return 'bg-sky-500/15 text-sky-300';
  return 'bg-violet-500/15 text-violet-300';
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
}: ConceptPanelProps) {
  const [groupFilter, setGroupFilter] = useState<'All' | DefenseGroup>('All');
  const [quizOpenBranchId, setQuizOpenBranchId] = useState<string | null>(null);
  const [quizAnswerByBranch, setQuizAnswerByBranch] = useState<
    Record<string, number>
  >({});

  const movePairs = groupMovesIntoPairs(activeBranch.canonicalMoves);
  const isInspecting = inspectedPly !== null;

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

  return (
    <div className="flex flex-col gap-4">
      {/* Выбор ветки и режима */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 shadow-lg shadow-black/20">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Ветки репертуара
            </span>
            <span
              title={`Источник частот: ${statsSource === 'lichess-explorer' ? 'Lichess Explorer' : 'базовый пул 1600–2000'}`}
              className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-400"
            >
              Пул 1600–2000
            </span>
          </div>

          <div
            role="group"
            aria-label="Режим изучения"
            className="inline-flex rounded-lg border border-slate-700/80 bg-slate-950/80 p-0.5"
          >
            <button
              type="button"
              onClick={() => onToggleMode('learn')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === 'learn'
                  ? 'bg-amber-500/20 text-amber-300 shadow-sm ring-1 ring-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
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
                  ? 'bg-emerald-500/20 text-emerald-300 shadow-sm ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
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
            {DEFENSE_GROUPS.map((group) => {
              const isSelected = groupFilter === group.key;
              return (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => setGroupFilter(group.key)}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium transition ${
                    isSelected
                      ? 'bg-slate-700/90 text-slate-100 ring-1 ring-slate-600'
                      : 'bg-slate-950/60 text-slate-400 hover:bg-slate-800/80 hover:text-slate-200'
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/40 transition hover:bg-amber-500/30"
            >
              <Play className="h-3 w-3" />
              Тренировать эту ветку
            </button>
          )}
        </div>

        {/* Компактные карточки веток */}
        <div className="grid max-h-[260px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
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
                    ? 'border-amber-500/60 bg-amber-500/10 text-slate-100'
                    : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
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
                    <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                      {branch.eco}
                    </span>
                    <span className="rounded bg-slate-800/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-300/90">
                      ~{branch.poolShare}%
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-emerald-400/90">
                    {masteryPct}%
                  </span>
                </div>
                <span className="mt-1 text-xs font-semibold leading-snug">
                  {branch.shortName}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Карточка идеи и обратная связь */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-lg shadow-black/20">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-xs font-medium text-slate-200">
              {currentNode.branchName}
            </span>
            <span className="font-mono text-xs text-slate-400">
              Ход {currentNode.moveNumber}
            </span>
          </div>

          {isInspecting ? (
            <button
              type="button"
              onClick={() => onInspectPly(null)}
              className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/30 transition hover:bg-sky-500/25"
            >
              Вернуться к активному ходу
              <ArrowRight className="h-3 w-3" />
            </button>
          ) : feedback.kind === 'checking' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/30">
              <Loader2 className="h-3 w-3 animate-spin" />
              Анализ хода...
            </span>
          ) : feedback.kind === 'refutation' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30">
              <AlertTriangle className="h-3.5 w-3.5" />
              Опровержение
            </span>
          ) : isLineComplete ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
              <Sparkles className="h-3.5 w-3.5" />
              Линия пройдена
            </span>
          ) : feedback.kind === 'correct' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Верно ({feedback.san})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30">
              {currentNode.turn === 'w' ? 'Ход белых' : 'Ответ чёрных'}
            </span>
          )}
        </div>

        {/* Оценка движком */}
        {!isInspecting && feedback.kind === 'checking' && (
          <div className="mb-4 inline-flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-950/35 px-3.5 py-2 text-xs font-medium text-sky-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            Движок проверяет ваш ход ({feedback.playedSan})...
          </div>
        )}

        {/* Направленная эскалация на хорошей альтернативе */}
        {!isInspecting && feedback.kind === 'good_alt' && (
          <div className="mb-4 rounded-lg border border-sky-500/40 bg-sky-950/35 px-4 py-3 text-sm text-sky-100">
            <div className="font-semibold text-sky-300">
              {feedback.attemptCount === 1
                ? `Хороший ход (${feedback.playedSan}), без штрафа!`
                : `Снова неплохой ход (${feedback.playedSan}), без штрафа`}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-sky-100/90">
              {feedback.attemptCount === 1 ? (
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
            {feedback.note && (
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                {feedback.note}
              </p>
            )}
          </div>
        )}

        {/* Опровержение */}
        {!isInspecting && feedback.kind === 'refutation' && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-950/40 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-rose-200">
                  Ошибка: <span className="font-mono">{feedback.playedSan}</span>{' '}
                  <span className="text-rose-400">→</span> Ответ:{' '}
                  <span className="font-mono">{feedback.refutationSan}</span>
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-rose-100/90">
                  {feedback.reason}
                </p>
                <button
                  type="button"
                  onClick={onTryAgain}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-400/60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Попробовать снова (откат 2 полуходов)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Заголовок, объяснение идеи и личная заметка */}
        {showConceptDetails ? (
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-100">
              {currentNode.conceptTitle ?? activeBranch.name}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
              {currentNode.explanation ?? activeBranch.description}
            </p>

            {currentNode.whyNotAlternative && (
              <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs leading-relaxed text-slate-300">
                <span className="font-semibold text-amber-300">
                  Почему именно этот ход?{' '}
                </span>
                {currentNode.whyNotAlternative}
              </div>
            )}

            {currentNode.turn === 'w' && currentNode.expectedMove && (
              <MnemonicNoteBox
                key={currentNode.id}
                nodeId={currentNode.id}
                initialText={profile.notes[currentNode.id]?.text ?? ''}
                onSave={onSaveNote}
              />
            )}

            {currentNode.expectedMove && !isLineComplete && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono font-semibold text-emerald-300">
                  Цель: {currentNode.moveNumber}. {currentNode.expectedMove.san}
                </span>
                {currentNode.arrows && currentNode.arrows.length > 0 && (
                  <span>Стрелки плана показаны на доске</span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-start gap-2.5">
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Проверка памяти — подсказки скрыты
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  {hintLevel === 0 &&
                    'Найдите сильнейший ход за белых в этой позиции. Идея и стрелки откроются сразу после верного ответа.'}
                  {hintLevel === 1 &&
                    'Подсказка 1/2: посмотрите на фигуру на подсвеченной жёлтым клетке.'}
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
        <section className="rounded-xl border border-emerald-500/30 bg-slate-900/80 p-5 shadow-lg shadow-black/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-100">
                План в миттельшпиле: {middlegamePlan.structureName}
              </h3>
            </div>
            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              Ключевой прорыв: {middlegamePlan.keyBreak}
            </span>
          </div>

          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-slate-300">
            {middlegamePlan.whitePlan.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-400">
            <strong className="text-slate-300">Контригра чёрных:</strong>{' '}
            {middlegamePlan.blackCounterplay}
          </p>

          <div className="mt-3">
            {!quizOpen ? (
              <button
                type="button"
                onClick={() => setQuizOpenBranchId(activeBranch.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Проверить понимание плана
              </button>
            ) : (
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5">
                <p className="text-xs font-semibold text-slate-100">
                  {middlegamePlan.planQuiz.question}
                </p>
                <div className="mt-2.5 space-y-1.5">
                  {middlegamePlan.planQuiz.options.map((opt, idx) => {
                    const isPicked = selectedQuizIdx === idx;
                    const isCorrect = idx === middlegamePlan.planQuiz.correctIndex;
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
                              ? 'border-slate-800 bg-slate-900 text-slate-200 hover:border-amber-500/50'
                              : isCorrect
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                                : isPicked
                                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                                  : 'border-slate-800/70 bg-slate-900/50 text-slate-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                        {isPicked && (
                          <p
                            className={`mt-1 px-1 text-[11px] leading-relaxed ${
                              isCorrect ? 'text-emerald-300' : 'text-rose-300'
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
            )}
          </div>
        </section>
      )}

      {/* Интерактивная лента ходов */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 shadow-lg shadow-black/20">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Прогресс линии
          </span>
          <span className="font-mono text-xs text-slate-400">
            {playedPlyCount}/{activeBranch.canonicalMoves.length} полуходов
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-slate-800/80 bg-slate-950/70 px-3 py-2.5 font-mono text-xs">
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
              const hideAnswer =
                mode === 'test' && !isPlayed && isWhiteMove && !isLineComplete;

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
                        ? 'bg-amber-500/20 font-semibold text-amber-300 ring-1 ring-amber-500/40'
                        : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {item.san}
                  </button>
                );
              }

              return (
                <span key={item.plyIndex} className="rounded px-1.5 py-0.5 text-slate-600">
                  {hideAnswer ? '???' : item.san}
                </span>
              );
            };

            return (
              <span key={pair.moveNumber} className="inline-flex items-center gap-1">
                <span className="text-slate-500">{pair.moveNumber}.</span>
                {renderMove(pair.white, true)}
                {renderMove(pair.black, false)}
              </span>
            );
          })}
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!canRequestHint}
            onClick={onHint}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3.5 py-2 text-xs font-semibold text-slate-100 transition hover:border-amber-500/50 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {hintLevel === 0 ? (
              <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
            )}
            {hintLevel === 0
              ? 'Подсказка (клетка)'
              : hintLevel === 1
                ? 'Подсказка (стрелка)'
                : 'Подсказка показана'}
          </button>

          <button
            type="button"
            onClick={onResetLine}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/70 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Сбросить линию
          </button>
        </div>
      </section>
    </div>
  );
}
