import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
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
  ShieldAlert,
} from 'lucide-react';
import { Rating } from 'ts-fsrs';
import {
  analyzeGamesForLeaks,
  type GameLeakReport,
  type WhiteLeakItem,
} from '../engine/gameLeakAnalyzer';
import {
  GameReviewView,
  type InitialGameReviewRequest,
} from './GameReviewView';
import { OpeningFamilyFilterBar } from './OpeningFamilyFilterBar';
import { ProfileAnalyticsView } from './ProfileAnalyticsView';
import {
  OPENINGS_REGISTRY,
  resolveFilterOpeningIds,
} from '../data/openingsRegistry';
import { buildPgnFromMovesSan } from '../engine/gameReviewEngine';
import { diagnoseUnexpectedMove } from '../engine/moveDiagnostics';
import { gradeNodeWithFsrs } from '../engine/progressStore';
import type {
  ExternalGame,
  ExternalPlatform,
  ExternalPlayerProfile,
  OpeningFilterValue,
  ProgressMap,
  UserProfile,
} from '../types/opening';

export interface GameLeaksViewProps {
  progress: ProgressMap;
  onProgressChange: (next: ProgressMap) => void;
  profile: UserProfile;
  onSaveLinkedAccount: (platform: ExternalPlatform, username: string) => void;
  onJumpToBranchPly: (branchId: string, plyCount: number) => void;
  activeSubTab?: 'analytics' | 'review' | 'leaks';
  onChangeSubTab?: (tab: 'analytics' | 'review' | 'leaks') => void;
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
  activeSubTab,
  onChangeSubTab,
}: GameLeaksViewProps) {
  const [localSubTab, setLocalSubTab] = useState<'analytics' | 'review' | 'leaks'>(
    'analytics'
  );
  const gamesSubTab = activeSubTab ?? localSubTab;
  const setGamesSubTab = (tab: 'analytics' | 'review' | 'leaks') => {
    setLocalSubTab(tab);
    onChangeSubTab?.(tab);
  };
  const [reviewRequest, setReviewRequest] =
    useState<InitialGameReviewRequest | null>(null);
  const [sampleLimit, setSampleLimit] = useState<30 | 60 | 100>(60);
  const [externalProfile, setExternalProfile] =
    useState<ExternalPlayerProfile | null>(null);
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
  const [openingFilter, setOpeningFilter] = useState<OpeningFilterValue>({
    kind: 'all',
  });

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
    return analyzeGamesForLeaks(games, OPENINGS_REGISTRY);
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

    const allowedOpeningIds = resolveFilterOpeningIds(openingFilter);

    for (const leak of baseReport.leaks) {
      if (
        allowedOpeningIds &&
        (!leak.openingId || !allowedOpeningIds.includes(leak.openingId))
      ) {
        continue;
      }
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
  }, [baseReport, verifiedOverrides, openingFilter]);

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
        `./api/games/profile?platform=${encodeURIComponent(
          platform
        )}&username=${encodeURIComponent(trimmed)}&limit=${sampleLimit}`
      );
      const data = (await res.json()) as {
        profile?: ExternalPlayerProfile;
        games?: ExternalGame[];
        totalScanned?: number;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error ?? 'Не удалось загрузить партии.');
        return;
      }

      setExternalProfile(data.profile ?? null);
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
        leak.expectedSan,
        undefined,
        leak.userColor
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

  const handleOpenFullReview = (game: ExternalGame) => {
    const white =
      game.userColor === 'black' ? game.opponent : username || 'Игрок';
    const black =
      game.userColor === 'black' ? username || 'Игрок' : game.opponent;
    const resultStr =
      game.result === 'draw'
        ? '1/2-1/2'
        : game.result === 'win'
          ? game.userColor === 'black'
            ? '0-1'
            : '1-0'
          : game.userColor === 'black'
            ? '1-0'
            : '0-1';

    const pgn = buildPgnFromMovesSan(game.movesSan, {
      white,
      black,
      result: resultStr,
    });
    setReviewRequest({
      id: `${game.id}-${Date.now()}`,
      pgn,
      orientation: game.userColor ?? 'white',
    });
    setGamesSubTab('review');
  };

  const leakGameIds = useMemo(() => {
    if (!baseReport) return undefined;
    return new Set(baseReport.leaks.map((l) => l.gameId));
  }, [baseReport]);

  return (
    <div
      className={`flex flex-col gap-4 ${
        gamesSubTab === 'review' ? 'lg:h-full lg:gap-0 lg:overflow-hidden' : ''
      }`}
    >
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:w-fit lg:hidden">
        <button
          type="button"
          onClick={() => setGamesSubTab('analytics')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            gamesSubTab === 'analytics'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Анализ профиля
        </button>
        <button
          type="button"
          onClick={() => setGamesSubTab('review')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            gamesSubTab === 'review'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Search className="h-3.5 w-3.5" />
          Разбор партии
        </button>
        <button
          type="button"
          onClick={() => setGamesSubTab('leaks')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            gamesSubTab === 'leaks'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          Пробоины репертуара
        </button>
      </div>

      {gamesSubTab !== 'review' && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <h2 className="font-serif-title text-base font-semibold text-[var(--text-primary)]">
            Подключение аккаунта Lichess / Chess.com
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Одна загрузка сразу обновляет и статистику профиля (рейтинги, дебюты,
            тильт), и детектор пробоин репертуара.
          </p>

          <form
            onSubmit={handleFetch}
            className="mt-4 flex flex-wrap items-center gap-2.5"
          >
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5">
              <button
                type="button"
                onClick={() => handleSelectPlatform('lichess')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  platform === 'lichess'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Lichess
              </button>
              <button
                type="button"
                onClick={() => handleSelectPlatform('chesscom')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  platform === 'chesscom'
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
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
              className="min-w-[160px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
            />

            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-0.5 text-xs">
              {([30, 60, 100] as const).map((lim) => (
                <button
                  key={lim}
                  type="button"
                  onClick={() => setSampleLimit(lim)}
                  className={`rounded-md px-2 py-1 font-mono font-medium transition ${
                    sampleLimit === lim
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {lim}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Загрузить и проанализировать
            </button>
          </form>

          {error && (
            <div className="mt-3 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </div>
          )}
        </section>
      )}

      {gamesSubTab === 'analytics' ? (
        <ProfileAnalyticsView
          profileData={externalProfile}
          games={games}
          leakGameIds={leakGameIds}
          onOpenFullReview={handleOpenFullReview}
        />
      ) : gamesSubTab === 'review' ? (
        <GameReviewView
          key={reviewRequest?.id ?? 'default'}
          initialRequest={reviewRequest}
        />
      ) : (
        <div className="flex flex-col gap-5">

      {baseReport && (
        <>
          {/* Сводка */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-xs text-[var(--text-muted)]">
                Партий по базе (из {totalScanned})
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[var(--text-primary)]">
                {baseReport.totalGames}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-xs text-[var(--text-muted)]">Общий винрейт</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[var(--success)]">
                {baseReport.winRatePct}%
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-xs text-[var(--text-muted)]">Точность по теории</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[var(--info)]">
                {baseReport.theoryAccuracyPct}%
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-xs text-[var(--text-muted)]">Пробоины (ошибки)</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[var(--danger)]">
                {activeLeaks.length}
              </div>
            </div>
          </section>

          <OpeningFamilyFilterBar
            value={openingFilter}
            onChange={setOpeningFilter}
          />

          {baseReport.totalGames === 0 ? (
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-muted)]">
              Среди последних {totalScanned} партий не найдено партий из ваших
              дебютных колод.
            </section>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Список пробоин */}
                <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-[var(--danger)]" />
                      <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
                        Пробоины ({activeLeaks.length})
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {hasUnverified && (
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void handleVerifyLeaksWithEngine()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--info-border)] bg-[var(--info-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--info)] transition hover:bg-[var(--info-soft)] disabled:opacity-60"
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
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--danger-contrast)] transition hover:opacity-90 disabled:bg-[var(--success-bg)] disabled:text-[var(--success-contrast)]"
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
                    <p className="text-sm text-[var(--success)]">
                      Чистая игра! Настоящих пробоин в изученных позициях не
                      обнаружено.
                    </p>
                  ) : (
                    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                      {activeLeaks.map((leak, idx) => (
                        <div
                          key={`${leak.gameId}-${idx}`}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  leak.userColor === 'white'
                                    ? 'bg-[var(--bg-surface-2)] text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]'
                                    : 'bg-[var(--bg-surface)] text-[var(--text-muted)] ring-1 ring-[var(--border-strong)]'
                                }`}
                              >
                                {leak.userColor === 'white' ? '♔ Белыми' : '♚ Чёрными'}
                              </span>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {leak.branchName} · Ход {leak.moveNumber}
                              </span>
                              {leak.verificationStatus === 'engine_blunder' &&
                                leak.evalDropCp !== undefined && (
                                  <span className="rounded bg-[var(--danger-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--danger)]">
                                    Пробоина · -
                                    {(leak.evalDropCp / 100).toFixed(1)}
                                  </span>
                                )}
                              {leak.verificationStatus === 'curated_mistake' && (
                                <span className="rounded bg-[var(--danger-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--danger)]">
                                  Типичный зевок
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              vs {leak.opponent}
                              {leak.opponentRating
                                ? ` (${leak.opponentRating})`
                                : ''}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[var(--text-muted)]">
                            Вы сыграли{' '}
                            <span className="font-mono font-semibold text-[var(--danger)]">
                              {leak.moveNumber}. {leak.playedSan}
                            </span>{' '}
                            вместо{' '}
                            <span className="font-mono font-semibold text-[var(--success)]">
                              {leak.moveNumber}. {leak.expectedSan}
                            </span>
                          </p>
                          {leak.refutationNote && (
                            <p className="mt-1 text-[11px] text-[var(--text-primary)]">
                              {leak.refutationNote}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            {(() => {
                              const matchedGame = games?.find(
                                (g) => g.id === leak.gameId
                              );
                              return matchedGame ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenFullReview(matchedGame)}
                                  className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] transition hover:brightness-95"
                                >
                                  <Search className="h-3 w-3" />
                                  Полный разбор
                                </button>
                              ) : null;
                            })()}
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToBranchPly(leak.branchId, leak.plyCount)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-border)]"
                            >
                              <Eye className="h-3 w-3 text-[var(--accent)]" />
                              Посмотреть на доске
                            </button>
                            <a
                              href={leak.gameUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[var(--info)] transition hover:underline"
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
                <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
                  <h3 className="font-serif-title mb-3 text-sm font-semibold text-[var(--text-primary)]">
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
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] p-3"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {st.branchName}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              {st.games} игр · {st.wins}W/{st.draws}D/{st.losses}L
                            </span>
                          </div>
                          <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
                            <div
                              className="bg-[var(--success-bg)]"
                              style={{ width: `${wPct}%` }}
                            />
                            <div
                              className="bg-[var(--text-muted)]/60"
                              style={{ width: `${dPct}%` }}
                            />
                            <div
                              className="bg-[var(--danger-bg)]"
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
                <section className="rounded-xl border border-[var(--info-border)] bg-[var(--bg-surface)] p-4">
                  <button
                    type="button"
                    onClick={() => setShowAlternatives((v) => !v)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-[var(--info)]" />
                      <h3 className="font-serif-title text-sm font-semibold text-[var(--text-primary)]">
                        Книжные альтернативы и перестановки (
                        {totalBookAndTransp})
                      </h3>
                    </div>
                    {showAlternatives ? (
                      <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                    )}
                  </button>

                  {showAlternatives && (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {baseReport.transpositions.map((tr, idx) => (
                        <div
                          key={`tr-${tr.gameId}-${idx}`}
                          className="rounded-lg border border-[var(--info-border)] bg-[var(--bg-deep)] p-3 text-xs"
                        >
                          <div className="font-semibold text-[var(--info)]">
                            Перестановка ходов · Ход {tr.moveNumber} (
                            <span className="font-mono">{tr.playedSan}</span>{' '}
                            вместо{' '}
                            <span className="font-mono">{tr.expectedSan}</span>)
                          </div>
                          <p className="mt-1 text-[var(--text-muted)]">
                            Позиция вернулась в ветку «{tr.branchName}» на{' '}
                            {tr.rejoinedAtMove}-м ходу — ошибки нет.
                          </p>
                        </div>
                      ))}

                      {baseReport.bookAlternatives.map((alt, idx) => (
                        <div
                          key={`ba-${alt.gameId}-${idx}`}
                          className="rounded-lg border border-[var(--info-border)] bg-[var(--bg-deep)] p-3 text-xs"
                        >
                          <div className="font-semibold text-[var(--info)]">
                            Книжная альтернатива · Ход {alt.moveNumber}.{' '}
                            <span className="font-mono">{alt.playedSan}</span>
                          </div>
                          <p className="mt-1 text-[var(--text-muted)]">{alt.note}</p>
                        </div>
                      ))}

                      {engineAlternatives.map((ea, idx) => (
                        <div
                          key={`ea-${ea.gameId}-${idx}`}
                          className="rounded-lg border border-[var(--info-border)] bg-[var(--bg-deep)] p-3 text-xs"
                        >
                          <div className="font-semibold text-[var(--info)]">
                            Играбельная альтернатива (≤ 0.4 пешки) · Ход{' '}
                            {ea.moveNumber}.{' '}
                            <span className="font-mono">{ea.playedSan}</span>
                          </div>
                          <p className="mt-1 text-[var(--text-muted)]">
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
              {games && games.length > 0 && (
                <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
                  <h3 className="font-serif-title mb-3 text-sm font-semibold text-[var(--text-primary)]">
                    Загруженные партии ({games.length}) — выберите для полного разбора
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {games.slice(0, 12).map((g) => (
                      <div
                        key={g.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-deep)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[var(--text-primary)]">
                            {g.userColor === 'black' ? '♚' : '♔'} vs {g.opponent}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {g.result === 'win'
                              ? 'Победа'
                              : g.result === 'draw'
                                ? 'Ничья'
                                : 'Поражение'}{' '}
                            · {Math.ceil(g.movesSan.length / 2)} ход.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenFullReview(g)}
                          className="shrink-0 rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] hover:brightness-95"
                        >
                          Полный разбор
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}
        </div>
      )}
    </div>
  );
}
