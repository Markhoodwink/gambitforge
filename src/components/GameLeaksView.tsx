import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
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
  type WhiteLeakItem,
} from '../engine/gameLeakAnalyzer';
import { diagnoseUnexpectedMove } from '../engine/moveDiagnostics';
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

interface EngineAlternativeItem {
  gameId: string;
  gameUrl: string;
  opponent: string;
  branchName: string;
  moveNumber: number;
  playedSan: string;
  expectedSan: string;
  evalDropCp: number;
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
  const [showAlternatives, setShowAlternatives] = useState<boolean>(true);

  const [verifying, setVerifying] = useState<boolean>(false);
  const [verifyProgress, setVerifyProgress] = useState<{
    done: number;
    total: number;
  }>({ done: 0, total: 0 });
  const [verifiedOverrides, setVerifiedOverrides] = useState<
    Record<
      string,
      | { kind: 'alternative'; evalDropCp: number }
      | { kind: 'blunder'; evalDropCp: number; refutationSan?: string }
    >
  >({});

  const baseReport: GameLeakReport | null = useMemo(() => {
    if (!games) return null;
    return analyzeGamesForLeaks(games);
  }, [games]);

  const { activeLeaks, engineAlternatives } = useMemo(() => {
    if (!baseReport) {
      return {
        activeLeaks: [] as WhiteLeakItem[],
        engineAlternatives: [] as EngineAlternativeItem[],
      };
    }

    const remainingLeaks: WhiteLeakItem[] = [];
    const downgradedAlts: EngineAlternativeItem[] = [];

    for (const leak of baseReport.leaks) {
      const key = `${leak.gameId}:${leak.plyCount}`;
      const override = verifiedOverrides[key];
      if (override?.kind === 'alternative') {
        downgradedAlts.push({
          gameId: leak.gameId,
          gameUrl: leak.gameUrl,
          opponent: leak.opponent,
          branchName: leak.branchName,
          moveNumber: leak.moveNumber,
          playedSan: leak.playedSan,
          expectedSan: leak.expectedSan,
          evalDropCp: override.evalDropCp,
        });
      } else if (override?.kind === 'blunder') {
        remainingLeaks.push({
          ...leak,
          verificationStatus: 'engine_blunder',
          evalDropCp: override.evalDropCp,
          refutationNote: override.refutationSan
            ? `Опровержение движка: ${override.refutationSan} · Потеря ${(
                override.evalDropCp / 100
              ).toFixed(1)} пешки`
            : leak.refutationNote,
        });
      } else {
        remainingLeaks.push(leak);
      }
    }

    return {
      activeLeaks: remainingLeaks,
      engineAlternatives: downgradedAlts,
    };
  }, [baseReport, verifiedOverrides]);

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
    setVerifiedOverrides({});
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

  const handleVerifyLeaksWithEngine = async () => {
    if (!baseReport || verifying) return;
    const toVerify = activeLeaks.filter(
      (l) => l.verificationStatus === 'unverified'
    );
    if (toVerify.length === 0) return;

    setVerifying(true);
    setVerifyProgress({ done: 0, total: toVerify.length });

    const nextOverrides = { ...verifiedOverrides };
    let done = 0;

    for (const leak of toVerify) {
      const diag = await diagnoseUnexpectedMove(
        leak.fenBefore,
        leak.fenAfter,
        leak.expectedSan
      );
      const key = `${leak.gameId}:${leak.plyCount}`;
      if (diag.kind === 'alternative') {
        nextOverrides[key] = {
          kind: 'alternative',
          evalDropCp: diag.evalDropCp,
        };
      } else {
        nextOverrides[key] = {
          kind: 'blunder',
          evalDropCp: diag.evalDropCp,
          refutationSan: diag.refutationSan,
        };
      }
      done += 1;
      setVerifyProgress({ done, total: toVerify.length });
      setVerifiedOverrides({ ...nextOverrides });
    }

    setVerifying(false);
  };

  const handleSendAllLeaksToFsrs = () => {
    if (activeLeaks.length === 0) return;
    const uniqueNodeIds = Array.from(new Set(activeLeaks.map((l) => l.nodeId)));
    let next = progress;
    for (const id of uniqueNodeIds) {
      next = gradeNodeWithFsrs(next, id, Rating.Again, null).nextProgress;
    }
    onProgressChange(next);
    setSentAll(true);
  };

  const hasUnverified = activeLeaks.some(
    (l) => l.verificationStatus === 'unverified'
  );
  const totalBookAndTransp =
    (baseReport?.transpositions.length ?? 0) +
    (baseReport?.bookAlternatives.length ?? 0) +
    engineAlternatives.length;

  return (
    <div className="flex flex-col gap-5">
      {/* Поиск игрока */}
      <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
        <h2 className="font-serif-title text-base font-semibold text-[#f2ece1]">
          Детектор пробоин по реальным партиям
        </h2>
        <p className="mt-1 text-xs text-[#a89e8e]">
          Загрузите до 60 последних партий белыми с Lichess или Chess.com —
          анализатор учитывает перестановки ходов и книжные альтернативы.
        </p>

        <form
          onSubmit={handleFetch}
          className="mt-4 flex flex-wrap items-center gap-2.5"
        >
          <div className="inline-flex rounded-lg border border-[#ece0cc]/12 bg-[#161411] p-0.5">
            <button
              type="button"
              onClick={() => handleSelectPlatform('lichess')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                platform === 'lichess'
                  ? 'bg-[#d4a253]/18 text-[#d4a253]'
                  : 'text-[#a89e8e] hover:text-[#f2ece1]'
              }`}
            >
              Lichess
            </button>
            <button
              type="button"
              onClick={() => handleSelectPlatform('chesscom')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                platform === 'chesscom'
                  ? 'bg-[#528c62]/20 text-[#67a978]'
                  : 'text-[#a89e8e] hover:text-[#f2ece1]'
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
            className="min-w-[180px] flex-1 rounded-lg border border-[#ece0cc]/12 bg-[#161411] px-3 py-2 text-sm text-[#f2ece1] placeholder-[#a89e8e]/60 focus:border-[#d4a253]/60 focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4a253] px-4 py-2 text-xs font-semibold text-[#131210] transition hover:bg-[#e0b268] disabled:opacity-60"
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
          <div className="mt-3 rounded-lg border border-[#c95353]/40 bg-[#c95353]/12 px-3 py-2 text-xs text-[#f2ece1]">
            {error}
          </div>
        )}
      </section>

      {baseReport && (
        <>
          {/* Сводка */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
              <div className="text-xs text-[#a89e8e]">
                Партий в ФГ (из {totalScanned})
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#f2ece1]">
                {baseReport.totalGames}
              </div>
            </div>
            <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
              <div className="text-xs text-[#a89e8e]">Винрейт белыми</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#67a978]">
                {baseReport.winRatePct}%
              </div>
            </div>
            <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
              <div className="text-xs text-[#a89e8e]">Точность по теории</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#6b96b8]">
                {baseReport.theoryAccuracyPct}%
              </div>
            </div>
            <div className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4">
              <div className="text-xs text-[#a89e8e]">Пробоины (ошибки)</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#c95353]">
                {activeLeaks.length}
              </div>
            </div>
          </section>

          {baseReport.totalGames === 0 ? (
            <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-6 text-sm text-[#a89e8e]">
              Среди последних {totalScanned} партий не найдено партий за белых с
              дебютом 1. d4 d5 2. c4.
            </section>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Список пробоин */}
                <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-[#c95353]" />
                      <h3 className="font-serif-title text-sm font-semibold text-[#f2ece1]">
                        Пробоины ({activeLeaks.length})
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {hasUnverified && (
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void handleVerifyLeaksWithEngine()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#6b96b8]/35 bg-[#6b96b8]/14 px-3 py-1.5 text-xs font-semibold text-[#6b96b8] transition hover:bg-[#6b96b8]/22 disabled:opacity-60"
                        >
                          {verifying ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              {verifyProgress.done}/{verifyProgress.total}
                            </>
                          ) : (
                            <>
                              <Cpu className="h-3.5 w-3.5" />
                              Проверить пробоины движком
                            </>
                          )}
                        </button>
                      )}

                      {activeLeaks.length > 0 && (
                        <button
                          type="button"
                          disabled={sentAll}
                          onClick={handleSendAllLeaksToFsrs}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#c95353] px-3 py-1.5 text-xs font-semibold text-[#f2ece1] transition hover:opacity-90 disabled:bg-[#528c62]"
                        >
                          {sentAll ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Отправлено в FSRS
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
                  </div>

                  {activeLeaks.length === 0 ? (
                    <p className="text-sm text-[#67a978]">
                      Чистая игра! Настоящих пробоин в изученных позициях не
                      обнаружено.
                    </p>
                  ) : (
                    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                      {activeLeaks.map((leak, idx) => (
                        <div
                          key={`${leak.gameId}-${idx}`}
                          className="rounded-lg border border-[#ece0cc]/8 bg-[#161411] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#f2ece1]">
                                {leak.branchName} · Ход {leak.moveNumber}
                              </span>
                              {leak.verificationStatus === 'engine_blunder' &&
                                leak.evalDropCp !== undefined && (
                                  <span className="rounded bg-[#c95353]/18 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#c95353]">
                                    Пробоина · -
                                    {(leak.evalDropCp / 100).toFixed(1)}
                                  </span>
                                )}
                              {leak.verificationStatus === 'curated_mistake' && (
                                <span className="rounded bg-[#c95353]/18 px-1.5 py-0.5 text-[10px] font-semibold text-[#c95353]">
                                  Типичный зевок
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[#a89e8e]">
                              vs {leak.opponent}
                              {leak.opponentRating
                                ? ` (${leak.opponentRating})`
                                : ''}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#a89e8e]">
                            Вы сыграли{' '}
                            <span className="font-mono font-semibold text-[#c95353]">
                              {leak.moveNumber}. {leak.playedSan}
                            </span>{' '}
                            вместо{' '}
                            <span className="font-mono font-semibold text-[#67a978]">
                              {leak.moveNumber}. {leak.expectedSan}
                            </span>
                          </p>
                          {leak.refutationNote && (
                            <p className="mt-1 text-[11px] text-[#f2ece1]/80">
                              {leak.refutationNote}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToBranchPly(leak.branchId, leak.plyCount)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[#ece0cc]/12 bg-[#25221d] px-2.5 py-1 text-[11px] font-medium text-[#f2ece1] transition hover:border-[#d4a253]/40"
                            >
                              <Eye className="h-3 w-3 text-[#d4a253]" />
                              Посмотреть на доске
                            </button>
                            <a
                              href={leak.gameUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#6b96b8] transition hover:underline"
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
                <section className="rounded-xl border border-[#ece0cc]/10 bg-[#1c1a17] p-4 sm:p-5">
                  <h3 className="font-serif-title mb-3 text-sm font-semibold text-[#f2ece1]">
                    Результаты по веткам (W / D / L)
                  </h3>
                  <div className="space-y-3">
                    {baseReport.branchStats.map((st) => {
                      const wPct = Math.round((st.wins / st.games) * 100);
                      const dPct = Math.round((st.draws / st.games) * 100);
                      const lPct = Math.max(0, 100 - wPct - dPct);

                      return (
                        <div
                          key={st.branchId}
                          className="rounded-lg border border-[#ece0cc]/8 bg-[#161411] p-3"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#f2ece1]">
                              {st.branchName}
                            </span>
                            <span className="font-mono text-[11px] text-[#a89e8e]">
                              {st.games} игр · {st.wins}W/{st.draws}D/{st.losses}L
                            </span>
                          </div>
                          <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[#25221d]">
                            <div
                              className="bg-[#528c62]"
                              style={{ width: `${wPct}%` }}
                            />
                            <div
                              className="bg-[#a89e8e]/60"
                              style={{ width: `${dPct}%` }}
                            />
                            <div
                              className="bg-[#c95353]"
                              style={{ width: `${lPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Книжные альтернативы и перестановки */}
              {totalBookAndTransp > 0 && (
                <section className="rounded-xl border border-[#6b96b8]/25 bg-[#1c1a17] p-4">
                  <button
                    type="button"
                    onClick={() => setShowAlternatives((v) => !v)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-[#6b96b8]" />
                      <h3 className="font-serif-title text-sm font-semibold text-[#f2ece1]">
                        Книжные альтернативы и перестановки (
                        {totalBookAndTransp})
                      </h3>
                    </div>
                    {showAlternatives ? (
                      <ChevronUp className="h-4 w-4 text-[#a89e8e]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#a89e8e]" />
                    )}
                  </button>

                  {showAlternatives && (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {baseReport.transpositions.map((tr, idx) => (
                        <div
                          key={`tr-${tr.gameId}-${idx}`}
                          className="rounded-lg border border-[#6b96b8]/20 bg-[#161411] p-3 text-xs"
                        >
                          <div className="font-semibold text-[#6b96b8]">
                            Перестановка ходов · Ход {tr.moveNumber} (
                            <span className="font-mono">{tr.playedSan}</span>{' '}
                            вместо{' '}
                            <span className="font-mono">{tr.expectedSan}</span>)
                          </div>
                          <p className="mt-1 text-[#a89e8e]">
                            Позиция вернулась в ветку «{tr.branchName}» на{' '}
                            {tr.rejoinedAtMove}-м ходу — ошибки нет.
                          </p>
                        </div>
                      ))}

                      {baseReport.bookAlternatives.map((alt, idx) => (
                        <div
                          key={`ba-${alt.gameId}-${idx}`}
                          className="rounded-lg border border-[#6b96b8]/20 bg-[#161411] p-3 text-xs"
                        >
                          <div className="font-semibold text-[#6b96b8]">
                            Книжная альтернатива · Ход {alt.moveNumber}.{' '}
                            <span className="font-mono">{alt.playedSan}</span>
                          </div>
                          <p className="mt-1 text-[#a89e8e]">{alt.note}</p>
                        </div>
                      ))}

                      {engineAlternatives.map((ea, idx) => (
                        <div
                          key={`ea-${ea.gameId}-${idx}`}
                          className="rounded-lg border border-[#6b96b8]/20 bg-[#161411] p-3 text-xs"
                        >
                          <div className="font-semibold text-[#6b96b8]">
                            Играбельная альтернатива (≤ 0.4 пешки) · Ход{' '}
                            {ea.moveNumber}.{' '}
                            <span className="font-mono">{ea.playedSan}</span>
                          </div>
                          <p className="mt-1 text-[#a89e8e]">
                            Движок подтвердил равенство/перевес (потеря{' '}
                            {(ea.evalDropCp / 100).toFixed(2)} пешки по
                            сравнению с{' '}
                            <span className="font-mono">{ea.expectedSan}</span>
                            ).
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
