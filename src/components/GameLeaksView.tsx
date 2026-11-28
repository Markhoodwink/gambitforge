import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  Search,
  Send,
} from 'lucide-react';
import { Rating } from 'ts-fsrs';
import {
  analyzeGamesForLeaks,
  type GameLeakReport,
} from '../engine/gameLeakAnalyzer';
import { gradeNodeWithFsrs } from '../engine/progressStore';
import type {
  ExternalGame,
  ExternalPlatform,
  ProgressMap,
  UserProfile,
} from '../types/opening';

export interface GameLeaksViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onSaveLinkedAccount: (platform: ExternalPlatform, username: string) => void;
  onJumpToBranchPly: (branchId: string, plyCount: number) => void;
}

export function GameLeaksView({
  progress,
  onProgressChange,
  profile,
  onSaveLinkedAccount,
  onJumpToBranchPly,
}: GameLeaksViewProps) {
  const [platform, setPlatform] = useState<ExternalPlatform>(() =>
    profile.linkedAccounts.chesscom && !profile.linkedAccounts.lichess
      ? 'chesscom'
      : 'lichess'
  );
  const [username, setUsername] = useState<string>(
    () =>
      profile.linkedAccounts[
        profile.linkedAccounts.chesscom && !profile.linkedAccounts.lichess
          ? 'chesscom'
          : 'lichess'
      ] ?? ''
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [totalScanned, setTotalScanned] = useState<number>(0);
  const [games, setGames] = useState<ExternalGame[] | null>(null);
  const [sentAll, setSentAll] = useState<boolean>(false);

  const report: GameLeakReport | null = useMemo(() => {
    if (!games) return null;
    return analyzeGamesForLeaks(games);
  }, [games]);

  const handleSelectPlatform = (nextPlat: ExternalPlatform) => {
    setPlatform(nextPlat);
    const saved = profile.linkedAccounts[nextPlat];
    if (saved) setUsername(saved);
    setError(null);
  };

  const handleFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (trimmed.length < 2) {
      setError('Введите логин игрока на выбранной платформе.');
      return;
    }

    setError(null);
    setLoading(true);
    setSentAll(false);
    onSaveLinkedAccount(platform, trimmed);

    try {
      const res = await fetch(
        `./api/external/games?platform=${encodeURIComponent(
          platform
        )}&username=${encodeURIComponent(trimmed)}&limit=60`
      );
      const data = (await res.json()) as {
        games?: ExternalGame[];
        totalScanned?: number;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error ?? 'Не удалось загрузить партии.');
        return;
      }

      setGames(data.games ?? []);
      setTotalScanned(data.totalScanned ?? 0);
    } catch {
      setError('Нет связи с сервером анализа партий.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendAllLeaksToFsrs = () => {
    if (!report || report.leaks.length === 0) return;
    const uniqueNodeIds = Array.from(
      new Set(report.leaks.map((l) => l.nodeId))
    );
    let next = progress;
    for (const id of uniqueNodeIds) {
      next = gradeNodeWithFsrs(next, id, Rating.Again, null).nextProgress;
    }
    onProgressChange(next);
    setSentAll(true);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Поиск игрока */}
      <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-lg shadow-black/20">
        <h2 className="text-base font-semibold text-slate-100">
          Детектор пробоин по реальным партиям
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Загрузите до 60 последних партий белыми с Lichess или Chess.com — мы
          найдём, на каком ходу в ферзевом гамбите вы отклонились от репертуара.
        </p>

        <form
          onSubmit={handleFetch}
          className="mt-4 flex flex-wrap items-center gap-2.5"
        >
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => handleSelectPlatform('lichess')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                platform === 'lichess'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Lichess
            </button>
            <button
              type="button"
              onClick={() => handleSelectPlatform('chesscom')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                platform === 'chesscom'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Chess.com
            </button>
          </div>

          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Никнейм игрока"
            className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            Проверить партии
          </button>
        </form>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </section>

      {report && (
        <>
          {/* Сводка */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4">
              <div className="text-xs text-slate-400">
                Партий в ФГ (из {totalScanned})
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-100">
                {report.totalGames}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4">
              <div className="text-xs text-slate-400">Винрейт белыми</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {report.winRatePct}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4">
              <div className="text-xs text-slate-400">Точность по теории</div>
              <div className="mt-1 font-mono text-2xl font-bold text-sky-300">
                {report.theoryAccuracyPct}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4">
              <div className="text-xs text-slate-400">Найдено пробоин</div>
              <div className="mt-1 font-mono text-2xl font-bold text-rose-300">
                {report.leaks.length}
              </div>
            </div>
          </section>

          {report.totalGames === 0 ? (
            <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-sm text-slate-400">
              Среди последних {totalScanned} партий не найдено партий за белых с
              дебютом 1. d4 d5 2. c4.
            </section>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Список пробоин */}
              <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-lg shadow-black/20">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-400" />
                    <h3 className="text-sm font-semibold text-slate-100">
                      Список пробоин ({report.leaks.length})
                    </h3>
                  </div>

                  {report.leaks.length > 0 && (
                    <button
                      type="button"
                      disabled={sentAll}
                      onClick={handleSendAllLeaksToFsrs}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:bg-emerald-600/80"
                    >
                      {sentAll ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Пробоины отправлены
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          Отправить все пробоины в FSRS
                        </>
                      )}
                    </button>
                  )}
                </div>

                {report.leaks.length === 0 ? (
                  <p className="text-sm text-emerald-300">
                    Отлично! В найденных партиях белые ни разу не ошиблись в
                    изученных ветках.
                  </p>
                ) : (
                  <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                    {report.leaks.map((leak, idx) => (
                      <div
                        key={`${leak.gameId}-${idx}`}
                        className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-200">
                            {leak.branchName} · Ход {leak.moveNumber}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            vs {leak.opponent}
                            {leak.opponentRating ? ` (${leak.opponentRating})` : ''}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-300">
                          Вы сыграли{' '}
                          <span className="font-mono font-semibold text-rose-300">
                            {leak.moveNumber}. {leak.playedSan}
                          </span>{' '}
                          вместо{' '}
                          <span className="font-mono font-semibold text-emerald-300">
                            {leak.moveNumber}. {leak.expectedSan}
                          </span>
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToBranchPly(leak.branchId, leak.plyCount)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-500/50"
                          >
                            <Eye className="h-3 w-3 text-amber-400" />
                            Посмотреть на доске
                          </button>
                          <a
                            href={leak.gameUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-sky-300 transition hover:underline"
                          >
                            Открыть партию
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Статистика по веткам */}
              <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-lg shadow-black/20">
                <h3 className="mb-3 text-sm font-semibold text-slate-100">
                  Результаты по веткам (W / D / L)
                </h3>
                <div className="space-y-3">
                  {report.branchStats.map((st) => {
                    const wPct = Math.round((st.wins / st.games) * 100);
                    const dPct = Math.round((st.draws / st.games) * 100);
                    const lPct = Math.max(0, 100 - wPct - dPct);

                    return (
                      <div
                        key={st.branchId}
                        className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-200">
                            {st.branchName}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {st.games} игр · {st.wins}W/{st.draws}D/{st.losses}L
                          </span>
                        </div>
                        <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="bg-emerald-500"
                            style={{ width: `${wPct}%` }}
                          />
                          <div
                            className="bg-slate-400"
                            style={{ width: `${dPct}%` }}
                          />
                          <div
                            className="bg-rose-500"
                            style={{ width: `${lPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
