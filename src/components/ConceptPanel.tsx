import { useState } from 'react';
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
  mobilePickerOpen?: boolean;
  onCloseMobilePicker?: () => void;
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
  if (tier === 1) return 'bg-[#528c62]/18 text-[#67a978]';
  if (tier === 2) return 'bg-[#6b96b8]/18 text-[#6b96b8]';
  return 'bg-[#d4a253]/16 text-[#d4a253]';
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
}: ConceptPanelProps) {
  const [groupFilter, setGroupFilter] = useState<'All' | DefenseGroup>('All');
  const [quizOpenBranchId, setQuizOpenBranchId] = useState<string | null>(null);
  const [quizAnswerByBranch, setQuizAnswerByBranch] = useState<
    Record<string, number>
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
    <div className="flex flex-col gap-2.5 lg:gap-4">
      {/* Выбор ветки и режима — только на десктопе (на мобиле в нижней шторке) */}
      <section className="hidden rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 lg:block">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-wider text-[#a89e8e] uppercase">
              Ветки репертуара
            </span>
            <span
              title={`Источник частот: ${statsSource === 'lichess-explorer' ? 'Lichess Explorer' : 'базовый пул 1600–2000'}`}
              className="rounded bg-[#25221d] px-1.5 py-0.5 text-[10px] font-medium text-[#a89e8e]"
            >
              Пул 1600–2000
            </span>
          </div>

          <div
            role="group"
            aria-label="Режим изучения"
            className="inline-flex rounded-lg border border-[#ece0cc]/10 bg-[#161411] p-0.5"
          >
            <button
              type="button"
              onClick={() => onToggleMode('learn')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === 'learn'
                  ? 'bg-[#d4a253]/18 text-[#d4a253] ring-1 ring-[#d4a253]/35'
                  : 'text-[#a89e8e] hover:text-[#f2ece1]'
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
                  ? 'bg-[#528c62]/20 text-[#67a978] ring-1 ring-[#528c62]/40'
                  : 'text-[#a89e8e] hover:text-[#f2ece1]'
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
                      ? 'bg-[#25221d] text-[#f2ece1] ring-1 ring-[#ece0cc]/20'
                      : 'bg-[#161411] text-[#a89e8e] hover:bg-[#25221d] hover:text-[#f2ece1]'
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4a253]/16 px-2.5 py-1 text-xs font-semibold text-[#d4a253] ring-1 ring-[#d4a253]/35 transition hover:bg-[#d4a253]/25"
            >
              <Play className="h-3 w-3" />
              Тренировать эту ветку
            </button>
          )}
        </div>

        {/* Компактные карточки веток */}
        <div className="grid max-h-[250px] grid-cols-2 gap-2 overflow-y-auto pr-1">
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
                    ? 'border-[#d4a253]/55 bg-[#d4a253]/10 text-[#f2ece1]'
                    : 'border-[#ece0cc]/10 bg-[#161411] text-[#a89e8e] hover:border-[#ece0cc]/20 hover:bg-[#25221d] hover:text-[#f2ece1]'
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
                    <span className="rounded bg-[#25221d] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#f2ece1]">
                      {branch.eco}
                    </span>
                    <span className="rounded bg-[#25221d] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#d4a253]">
                      ~{branch.poolShare}%
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[#67a978]">
                    {masteryPct}%
                  </span>
                </div>
                <span className="mt-1 text-xs font-semibold leading-snug text-[#f2ece1]">
                  {branch.shortName}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Карточка идеи и обратная связь */}
      <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-3 lg:p-5">
        <div className="mb-2 hidden flex-wrap items-center justify-between gap-2 lg:flex">
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-[#ece0cc]/12 bg-[#25221d] px-2 py-0.5 text-xs font-medium text-[#f2ece1]">
              {currentNode.branchName}
            </span>
            <span className="font-mono text-xs text-[#a89e8e]">
              Ход {currentNode.moveNumber}
            </span>
          </div>

          {isInspecting ? (
            <button
              type="button"
              onClick={() => onInspectPly(null)}
              className="inline-flex items-center gap-1 rounded-full bg-[#6b96b8]/16 px-2.5 py-0.5 text-xs font-semibold text-[#6b96b8] ring-1 ring-[#6b96b8]/30 transition hover:bg-[#6b96b8]/25"
            >
              Вернуться к активному ходу
              <ArrowRight className="h-3 w-3" />
            </button>
          ) : feedback.kind === 'checking' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#6b96b8]/16 px-2.5 py-0.5 text-xs font-semibold text-[#6b96b8] ring-1 ring-[#6b96b8]/30">
              <Loader2 className="h-3 w-3 animate-spin" />
              Анализ хода...
            </span>
          ) : feedback.kind === 'refutation' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#c95353]/16 px-2.5 py-0.5 text-xs font-semibold text-[#c95353] ring-1 ring-[#c95353]/35">
              <AlertTriangle className="h-3.5 w-3.5" />
              Опровержение
            </span>
          ) : isLineComplete ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#528c62]/18 px-2.5 py-0.5 text-xs font-semibold text-[#67a978] ring-1 ring-[#528c62]/35">
              <Sparkles className="h-3.5 w-3.5" />
              Линия пройдена
            </span>
          ) : feedback.kind === 'correct' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#528c62]/18 px-2.5 py-0.5 text-xs font-semibold text-[#67a978] ring-1 ring-[#528c62]/35">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Верно ({feedback.san})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#d4a253]/14 px-2.5 py-0.5 text-xs font-semibold text-[#d4a253] ring-1 ring-[#d4a253]/30">
              {currentNode.turn === 'w' ? 'Ход белых' : 'Ответ чёрных'}
            </span>
          )}
        </div>

        {/* Оценка движком */}
        {!isInspecting && feedback.kind === 'checking' && (
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-lg border border-[#6b96b8]/35 bg-[#6b96b8]/12 px-3 py-1.5 text-xs font-medium text-[#f2ece1] lg:mb-4">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6b96b8]" />
            Движок проверяет ход ({feedback.playedSan})...
          </div>
        )}

        {/* Направленная эскалация на хорошей альтернативе */}
        {!isInspecting && feedback.kind === 'good_alt' && (
          <div className="mb-2.5 rounded-lg border border-[#6b96b8]/35 bg-[#6b96b8]/12 px-3 py-2 text-xs text-[#f2ece1] lg:mb-4 lg:px-4 lg:py-3">
            <div className="font-semibold text-[#6b96b8]">
              {feedback.attemptCount === 1
                ? `Хороший ход (${feedback.playedSan}), без штрафа!`
                : `Снова неплохой ход (${feedback.playedSan}), без штрафа`}
            </div>
            <p className="mt-1 leading-snug text-[#f2ece1]/90">
              {feedback.attemptCount === 1 ? (
                <>
                  Но в репертуаре другая идея:{' '}
                  <strong className="text-[#d4a253]">
                    «{currentNode.conceptTitle}»
                  </strong>
                  . Найдите ход под неё.
                </>
              ) : (
                <>
                  Подсказка: посмотрите на{' '}
                  <strong className="text-[#d4a253]">
                    подсвеченную фигуру
                  </strong>{' '}
                  для идеи «{currentNode.conceptTitle}».
                </>
              )}
            </p>
            {feedback.note && (
              <p className="mt-1 hidden text-[11px] leading-relaxed text-[#a89e8e] lg:block">
                {feedback.note}
              </p>
            )}
          </div>
        )}

        {/* Опровержение */}
        {!isInspecting && feedback.kind === 'refutation' && (
          <div className="mb-2.5 rounded-lg border border-[#c95353]/40 bg-[#c95353]/12 p-3 lg:mb-4 lg:p-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#c95353] lg:h-5 lg:w-5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#f2ece1] lg:text-sm">
                  Ошибка:{' '}
                  <span className="font-mono text-[#c95353]">
                    {feedback.playedSan}
                  </span>{' '}
                  <span className="text-[#a89e8e]">→</span> Ответ:{' '}
                  <span className="font-mono">{feedback.refutationSan}</span>
                </p>
                <p className="mt-1 text-xs leading-snug text-[#f2ece1]/90 lg:text-sm">
                  {feedback.reason}
                </p>
                <button
                  type="button"
                  onClick={onTryAgain}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#c95353] px-3 py-1.5 text-xs font-semibold text-[#f2ece1] transition hover:opacity-90"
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
            <h2 className="font-serif-title text-sm font-semibold tracking-tight text-[#f2ece1] lg:text-base">
              {currentNode.conceptTitle ?? activeBranch.name}
            </h2>
            <p className="mt-1 text-xs leading-snug text-[#a89e8e] lg:mt-1.5 lg:text-sm lg:leading-relaxed">
              {currentNode.explanation ?? activeBranch.description}
            </p>

            {currentNode.whyNotAlternative && (
              <div className="mt-2.5 hidden rounded-lg border border-[#ece0cc]/10 bg-[#161411] px-3 py-2 text-xs leading-relaxed text-[#a89e8e] lg:block">
                <span className="font-semibold text-[#d4a253]">
                  Почему именно этот ход?{' '}
                </span>
                {currentNode.whyNotAlternative}
              </div>
            )}

            {currentNode.turn === 'w' && currentNode.expectedMove && (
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
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#a89e8e] lg:mt-3">
                <span className="rounded border border-[#528c62]/35 bg-[#528c62]/14 px-2 py-0.5 font-mono font-semibold text-[#67a978]">
                  Цель: {currentNode.moveNumber}. {currentNode.expectedMove.san}
                </span>
                {currentNode.arrows && currentNode.arrows.length > 0 && (
                  <span className="hidden lg:inline">Стрелки плана показаны на доске</span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-[#ece0cc]/8 bg-[#161411] p-3 lg:p-4">
            <div className="flex items-start gap-2.5">
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-[#67a978]" />
              <div>
                <h2 className="font-serif-title text-sm font-semibold text-[#f2ece1]">
                  Проверка памяти — подсказки скрыты
                </h2>
                <p className="mt-1 text-xs leading-snug text-[#a89e8e] lg:text-sm">
                  {hintLevel === 0 &&
                    'Найдите сильнейший ход за белых. Идея и стрелки откроются сразу после ответа.'}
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
        <section className="rounded-xl border border-[#528c62]/30 bg-[#1c1a17] p-3.5 lg:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-[#67a978]" />
              <h3 className="font-serif-title text-sm font-bold text-[#f2ece1]">
                План: {middlegamePlan.structureName}
              </h3>
            </div>
            <span className="rounded bg-[#528c62]/15 px-2 py-0.5 text-[11px] font-semibold text-[#67a978]">
              Прорыв: {middlegamePlan.keyBreak}
            </span>
          </div>

          <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#a89e8e]">
            {middlegamePlan.whitePlan.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#67a978]" />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <p className="mt-2.5 rounded-lg border border-[#ece0cc]/10 bg-[#161411] px-3 py-2 text-xs text-[#a89e8e]">
            <strong className="text-[#f2ece1]">Контригра чёрных:</strong>{' '}
            {middlegamePlan.blackCounterplay}
          </p>

          <div className="mt-3">
            {!quizOpen ? (
              <button
                type="button"
                onClick={() => setQuizOpenBranchId(activeBranch.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#528c62]/18 px-3.5 py-2 text-xs font-semibold text-[#67a978] ring-1 ring-[#528c62]/35 transition hover:bg-[#528c62]/28"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Проверить понимание плана
              </button>
            ) : (
              <div className="rounded-lg border border-[#ece0cc]/10 bg-[#161411] p-3">
                <p className="text-xs font-semibold text-[#f2ece1]">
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
                              ? 'border-[#ece0cc]/10 bg-[#1c1a17] text-[#f2ece1] hover:border-[#d4a253]/50'
                              : isCorrect
                                ? 'border-[#528c62]/55 bg-[#528c62]/18 text-[#f2ece1]'
                                : isPicked
                                  ? 'border-[#c95353]/55 bg-[#c95353]/18 text-[#f2ece1]'
                                  : 'border-[#ece0cc]/6 bg-[#1c1a17]/60 text-[#a89e8e]/60'
                          }`}
                        >
                          {opt.label}
                        </button>
                        {isPicked && (
                          <p
                            className={`mt-1 px-1 text-[11px] leading-relaxed ${
                              isCorrect ? 'text-[#67a978]' : 'text-[#c95353]'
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

      {/* Интерактивная лента ходов (горизонтальный скролл в 1 строку на мобильных, перенос на десктопе) */}
      <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-2.5 lg:p-4">
        <div className="mb-2 hidden items-center justify-between lg:flex">
          <span className="text-xs font-semibold tracking-wider text-[#a89e8e] uppercase">
            Прогресс линии
          </span>
          <span className="font-mono text-xs text-[#a89e8e]">
            {playedPlyCount}/{activeBranch.canonicalMoves.length} полуходов
          </span>
        </div>

        <div className="flex flex-nowrap items-center gap-x-2 overflow-x-auto rounded-lg border border-[#ece0cc]/8 bg-[#161411] px-2.5 py-2 font-mono text-xs whitespace-nowrap lg:flex-wrap lg:gap-y-1.5 lg:px-3 lg:py-2.5 lg:whitespace-normal">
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
                        ? 'bg-[#d4a253]/20 font-semibold text-[#d4a253] ring-1 ring-[#d4a253]/40'
                        : 'text-[#f2ece1] hover:bg-[#25221d]'
                    }`}
                  >
                    {item.san}
                  </button>
                );
              }

              return (
                <span key={item.plyIndex} className="rounded px-1.5 py-0.5 text-[#a89e8e]/50">
                  {hideAnswer ? '???' : item.san}
                </span>
              );
            };

            return (
              <span key={pair.moveNumber} className="inline-flex items-center gap-1">
                <span className="text-[#a89e8e]/60">{pair.moveNumber}.</span>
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#ece0cc]/10 bg-[#161411] text-[#a89e8e] transition hover:text-[#f2ece1] disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={activeInspectPly >= playedPlyCount}
              onClick={() => handleStepPly(1)}
              aria-label="Следующий ход"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#ece0cc]/10 bg-[#161411] text-[#a89e8e] transition hover:text-[#f2ece1] disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canRequestHint}
              onClick={onHint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#ece0cc]/12 bg-[#25221d] px-3 py-1.5 text-xs font-semibold text-[#f2ece1] transition hover:border-[#d4a253]/40 disabled:cursor-not-allowed disabled:opacity-45 lg:px-3.5 lg:py-2"
            >
              {hintLevel === 0 ? (
                <Lightbulb className="h-3.5 w-3.5 text-[#d4a253]" />
              ) : (
                <HelpCircle className="h-3.5 w-3.5 text-[#d4a253]" />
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#ece0cc]/10 bg-[#161411] px-3 py-1.5 text-xs font-semibold text-[#a89e8e] transition hover:border-[#ece0cc]/25 hover:text-[#f2ece1] lg:px-3.5 lg:py-2"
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
          <div className="flex max-h-[85dvh] w-full flex-col rounded-t-2xl border-t border-[#ece0cc]/15 bg-[#1c1a17] p-4 pb-8 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-[#ece0cc]/10 pb-2.5">
              <div>
                <h3 className="font-serif-title text-base font-semibold text-[#f2ece1]">
                  Ветки репертуара (14)
                </h3>
                <p className="text-[11px] text-[#a89e8e]">
                  Выберите линию для разбора или тренировки
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseMobilePicker}
                aria-label="Закрыть выбор ветки"
                className="rounded-lg p-1.5 text-[#a89e8e] hover:bg-[#25221d] hover:text-[#f2ece1]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5">
              {DEFENSE_GROUPS.map((group) => (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => setGroupFilter(group.key)}
                  className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium ${
                    groupFilter === group.key
                      ? 'bg-[#d4a253]/18 text-[#d4a253] ring-1 ring-[#d4a253]/35'
                      : 'bg-[#161411] text-[#a89e8e]'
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
                className="mb-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#d4a253] px-3 py-2 text-xs font-semibold text-[#131210]"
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
                        ? 'border-[#d4a253]/55 bg-[#d4a253]/10 text-[#f2ece1]'
                        : 'border-[#ece0cc]/10 bg-[#161411] text-[#f2ece1]'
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
                        <span className="rounded bg-[#25221d] px-1.5 py-0.5 font-mono text-[10px] text-[#f2ece1]">
                          {branch.eco}
                        </span>
                        <span className="font-mono text-[10px] text-[#d4a253]">
                          ~{branch.poolShare}%
                        </span>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[#67a978]">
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
  );
}
