import { useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Download,
  Flame,
  Gamepad2,
  Lock,
  Map as MapIcon,
  Upload,
} from 'lucide-react';
import { ActivityStatsView } from './ActivityStatsView';
import { GameLeaksView } from './GameLeaksView';
import {
  QG_ALL_DECISION_IDS,
  QG_BRANCHES,
  QG_COLD_START_MAP,
  QG_NODES,
} from '../data/queensGambitRepertoire';
import {
  formatIntervalRussian,
  formatLatencySeconds,
} from '../engine/cognitiveEngine';
import { normalizeFen } from '../engine/openingGraph';
import {
  exportProgressJson,
  importProgressJson,
} from '../engine/progressBackup';
import { saveProgress } from '../engine/progressStore';
import type {
  ExternalPlatform,
  FsrsStatus,
  ProgressMap,
  UserProfile,
} from '../types/opening';

export interface MasteryMapViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onSaveLinkedAccount: (platform: ExternalPlatform, username: string) => void;
  onChangeDailyGoal: (goal: number) => void;
  onJumpToBranchPly: (branchId: string, plyCount: number) => void;
  onStartWeakSpotDrill: (weakNodeIds: string[]) => void;
}

interface BranchCell {
  nodeId: string;
  moveNumber: number;
  san: string;
  plyCount: number;
  status: FsrsStatus;
  hasWarning: boolean;
  isDueNow: boolean;
  isLocked: boolean;
  tooltip: string;
}

function getBranchCells(
  branchId: string,
  progress: ProgressMap,
  now: Date
): BranchCell[] {
  const branch = QG_BRANCHES.find((b) => b.id === branchId);
  if (!branch) return [];

  const nowMs = now.getTime();
  const chess = new Chess();
  const cells: BranchCell[] = [];

  for (let i = 0; i < branch.canonicalMoves.length; i += 1) {
    const san = branch.canonicalMoves[i];
    if (i >= 3 && chess.turn() === 'w') {
      const nodeId = normalizeFen(chess.fen());
      const node = QG_NODES[nodeId];
      if (node?.expectedMove) {
        const rec = progress[nodeId];
        const status: FsrsStatus = rec?.status ?? 'new';
        const hasWarning =
          Boolean(rec) && (rec.lapses >= 2 || rec.avgLatencyMs > 12000);
        const dueMs = rec && rec.attempts > 0 ? new Date(rec.card.due).getTime() : 0;
        const isDueNow = Boolean(rec) && rec.attempts > 0 && dueMs <= nowMs;
        const isLocked = Boolean(rec) && rec.attempts > 0 && dueMs > nowMs;

        let statusText = 'Новая';
        if (rec && rec.attempts > 0) {
          const intervalText = formatIntervalRussian(rec.card.due, now);
          if (isDueNow) {
            statusText = 'Доступно сейчас';
          } else if (status === 'mastered') {
            statusText = `Закреплено · ${intervalText}`;
          } else {
            statusText = `🔒 На консолидации — ${intervalText}`;
          }
          statusText += ` | Стабильность: ${rec.card.stability.toFixed(1)} дн. · Ошибок: ${rec.lapses}`;
        }

        cells.push({
          nodeId,
          moveNumber: chess.moveNumber(),
          san: node.expectedMove.san,
          plyCount: i,
          status,
          hasWarning,
          isDueNow,
          isLocked,
          tooltip: `Ход ${chess.moveNumber()}. ${node.expectedMove.san} — ${statusText}`,
        });
      }
    }
    chess.move(san);
  }
  return cells;
}

function cellClasses(status: FsrsStatus): string {
  if (status === 'mastered') {
    return 'border-[#528c62]/50 bg-[#528c62]/22 text-[#f2ece1] hover:bg-[#528c62]/32';
  }
  if (status === 'review') {
    return 'border-[#6b96b8]/50 bg-[#6b96b8]/20 text-[#f2ece1] hover:bg-[#6b96b8]/30';
  }
  if (status === 'learning') {
    return 'border-[#d4a253]/50 bg-[#d4a253]/20 text-[#f2ece1] hover:bg-[#d4a253]/30';
  }
  return 'border-[#ece0cc]/12 bg-[#161411] text-[#a89e8e] hover:border-[#ece0cc]/25 hover:text-[#f2ece1]';
}

export function MasteryMapView({
  progress,
  onProgressChange,
  profile,
  onSaveLinkedAccount,
  onChangeDailyGoal,
  onJumpToBranchPly,
  onStartWeakSpotDrill,
}: MasteryMapViewProps) {
  const [subTab, setSubTab] = useState<'heatmap' | 'games' | 'stats'>('heatmap');
  const [nowSnapshot] = useState<Date>(() => new Date());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const weakSpots = useMemo(() => {
    return QG_ALL_DECISION_IDS.map((id) => {
      const rec = progress[id];
      const ctx = QG_COLD_START_MAP[id];
      const node = QG_NODES[id];
      const riskScore =
        (rec?.lapses ?? 0) * 10000 +
        (rec?.avgLatencyMs ?? 0) +
        (rec?.status === 'learning' ? 1500 : 0);
      return { id, rec, ctx, node, riskScore };
    })
      .filter(
        (item) =>
          item.rec &&
          (item.rec.lapses > 0 ||
            item.rec.avgLatencyMs > 6000 ||
            item.rec.status === 'learning')
      )
      .sort((a, b) => b.riskScore - a.riskScore)
      .slice(0, 5);
  }, [progress]);

  const handleExport = () => {
    const json = exportProgressJson(progress);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gambitforge-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupNotice({ kind: 'ok', text: 'Резервная копия прогресса скачана.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const text = await file.text();
    const res = importProgressJson(text);
    if (!res.ok) {
      setBackupNotice({ kind: 'err', text: res.error });
      return;
    }

    saveProgress(res.progress);
    onProgressChange(res.progress);
    setBackupNotice({
      kind: 'ok',
      text: `Импортировано карточек: ${res.count}.`,
    });
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      {/* Подвкладки внутри «Карта» */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-1 sm:w-fit">
        <button
          type="button"
          onClick={() => setSubTab('heatmap')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'heatmap'
              ? 'bg-[#d4a253]/18 text-[#d4a253] ring-1 ring-[#d4a253]/35'
              : 'text-[#a89e8e] hover:text-[#f2ece1]'
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" />
          Тепловая карта
        </button>
        <button
          type="button"
          onClick={() => setSubTab('games')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'games'
              ? 'bg-[#d4a253]/18 text-[#d4a253] ring-1 ring-[#d4a253]/35'
              : 'text-[#a89e8e] hover:text-[#f2ece1]'
          }`}
        >
          <Gamepad2 className="h-3.5 w-3.5" />
          Мои партии
        </button>
        <button
          type="button"
          onClick={() => setSubTab('stats')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            subTab === 'stats'
              ? 'bg-[#d4a253]/18 text-[#d4a253] ring-1 ring-[#d4a253]/35'
              : 'text-[#a89e8e] hover:text-[#f2ece1]'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          Статистика и серия
        </button>
      </div>

      {subTab === 'games' ? (
        <GameLeaksView
          progress={progress}
          onProgressChange={onProgressChange}
          profile={profile}
          onSaveLinkedAccount={onSaveLinkedAccount}
          onJumpToBranchPly={onJumpToBranchPly}
        />
      ) : subTab === 'stats' ? (
        <ActivityStatsView
          profile={profile}
          progress={progress}
          onChangeDailyGoal={onChangeDailyGoal}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Тепловая карта по веткам и ходам */}
          <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MapIcon className="h-4 w-4 text-[#d4a253]" />
                <h2 className="font-serif-title text-base font-semibold text-[#f2ece1]">
                  Карта знаний по веткам (ходы 3–10)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#a89e8e]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#25221d] ring-1 ring-[#ece0cc]/15" />
                  Новая
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#d4a253]/70" />
                  Изучается
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#6b96b8]/70" />
                  На повторении
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#528c62]" />
                  Закреплено
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#c95353]" />
                  Риск / медленно
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {QG_BRANCHES.map((branch) => {
                const cells = getBranchCells(branch.id, progress, nowSnapshot);
                return (
                  <div
                    key={branch.id}
                    className="flex flex-col gap-2 rounded-lg border border-[#ece0cc]/8 bg-[#161411] p-3 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 lg:w-72">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            branch.tier === 1
                              ? 'bg-[#528c62]/18 text-[#67a978]'
                              : branch.tier === 2
                                ? 'bg-[#6b96b8]/18 text-[#6b96b8]'
                                : 'bg-[#d4a253]/16 text-[#d4a253]'
                          }`}
                        >
                          Ступень {branch.tier}
                        </span>
                        <span className="rounded bg-[#25221d] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#f2ece1]">
                          {branch.eco}
                        </span>
                        <span className="font-mono text-[11px] text-[#d4a253]">
                          ~{branch.poolShare}%
                        </span>
                      </div>
                      <div className="mt-1 truncate text-xs font-semibold text-[#f2ece1]">
                        {branch.shortName}
                      </div>
                    </div>

                    <div className="overflow-x-auto pb-0.5">
                      <div className="flex min-w-max flex-nowrap gap-1.5 sm:grid sm:min-w-0 sm:grid-cols-8">
                        {cells.map((cell) => (
                          <button
                            key={cell.nodeId}
                            type="button"
                            onClick={() =>
                              onJumpToBranchPly(branch.id, cell.plyCount)
                            }
                            title={cell.tooltip}
                            className={`relative flex min-w-[46px] flex-col items-center justify-center rounded-md border px-2 py-1.5 font-mono text-[11px] font-semibold transition sm:min-w-0 ${cellClasses(
                              cell.status
                            )} ${
                              cell.isDueNow
                                ? 'ring-2 ring-[#d4a253]/65'
                                : cell.isLocked
                                  ? 'opacity-85'
                                  : ''
                            }`}
                          >
                            <span className="text-[9px] opacity-65">
                              {cell.moveNumber}.
                            </span>
                            <span>{cell.san}</span>
                            {cell.isLocked && (
                              <Lock className="absolute top-1 left-1 h-2.5 w-2.5 opacity-60" />
                            )}
                            {cell.hasWarning && (
                              <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[#c95353] ring-2 ring-[#161411]" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Слабые места */}
            <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-[#c95353]" />
                  <h2 className="font-serif-title text-base font-semibold text-[#f2ece1]">
                    Слабые места
                  </h2>
                </div>

                {weakSpots.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartWeakSpotDrill(weakSpots.map((w) => w.id))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#c95353] px-3 py-1.5 text-xs font-semibold text-[#f2ece1] transition hover:opacity-90"
                  >
                    Отработать слабые места
                  </button>
                )}
              </div>

              {weakSpots.length === 0 ? (
                <p className="text-xs leading-relaxed text-[#a89e8e] sm:text-sm">
                  Пока нет проблемных позиций — пройдите сессию в «Умной
                  тренировке» или «Спарринге», чтобы алгоритм выявил уязвимые ходы.
                </p>
              ) : (
                <div className="space-y-2">
                  {weakSpots.map(({ id, rec, ctx, node }) => (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#ece0cc]/8 bg-[#161411] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#f2ece1]">
                          {node?.conceptTitle ?? ctx?.branchName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#a89e8e]">
                          {ctx?.branchName} · Ход {ctx?.moveNumber}.{' '}
                          <span className="font-mono text-[#67a978]">
                            {node?.expectedMove?.san}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono text-[11px]">
                        <div className="text-[#c95353]">
                          Ошибок: {rec?.lapses ?? 0}
                        </div>
                        <div className="text-[#a89e8e]">
                          {formatLatencySeconds(rec?.avgLatencyMs ?? 0)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Резервное копирование JSON */}
            <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
              <h2 className="font-serif-title text-base font-semibold text-[#f2ece1]">
                Резервная копия прогресса (JSON)
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#a89e8e] sm:text-sm">
                Экспортируйте память FSRS в файл, чтобы перенести прогресс между
                компьютером и телефоном.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#ece0cc]/12 bg-[#25221d] px-3.5 py-2 text-xs font-semibold text-[#f2ece1] transition hover:border-[#d4a253]/40"
                >
                  <Download className="h-3.5 w-3.5 text-[#d4a253]" />
                  Экспорт JSON
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#ece0cc]/10 bg-[#161411] px-3.5 py-2 text-xs font-semibold text-[#f2ece1] transition hover:border-[#ece0cc]/25"
                >
                  <Upload className="h-3.5 w-3.5 text-[#67a978]" />
                  Импорт JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              {backupNotice && (
                <div
                  className={`mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs ${
                    backupNotice.kind === 'ok'
                      ? 'bg-[#528c62]/18 text-[#67a978]'
                      : 'bg-[#c95353]/18 text-[#c95353]'
                  }`}
                >
                  {backupNotice.kind === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" />
                  )}
                  {backupNotice.text}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
