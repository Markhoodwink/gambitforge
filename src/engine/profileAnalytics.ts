import type {
  ExternalGame,
  ExternalPlayerProfile,
  TimeControlClass,
} from '../types/opening';

export interface ColorStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  drawPct: number;
  lossPct: number;
  scorePct: number;
}

export interface TimeControlStats {
  timeClass: Exclude<TimeControlClass, 'other'>;
  label: string;
  currentRating: number | null;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winPct: number;
  netRatingDelta: number | null;
}

export interface RatingTrendPoint {
  gameId: string;
  playedAt: number;
  rating: number;
  timeClass: TimeControlClass;
  result: 'win' | 'draw' | 'loss';
  opponent: string;
}

export interface OpeningPerfRow {
  key: string;
  name: string;
  eco?: string;
  color: 'white' | 'black';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  scorePct: number;
  status: 'strength' | 'weakness' | 'neutral';
  gambitForgeFamily?: string;
}

export interface LossTerminationSummary {
  totalLosses: number;
  checkmate: number;
  resignation: number;
  timeout: number;
  other: number;
  timeoutPct: number;
}

export interface LossLengthBucket {
  id: 'opening' | 'middlegame' | 'endgame';
  label: string;
  losses: number;
  totalGames: number;
  lossPctOfLosses: number;
}

export interface TiltAnalysis {
  postLossGames: number;
  postLossScorePct: number | null;
  freshGames: number;
  freshScorePct: number | null;
  scoreDropPct: number;
  tiltRisk: 'high' | 'moderate' | 'low';
}

export interface ProfileInsight {
  id: string;
  severity: 'strength' | 'warning' | 'tip';
  title: string;
  detail: string;
}

export interface PriorityReviewGame {
  game: ExternalGame;
  reasonTag: 'Быстрое поражение' | 'Пробоина в дебюте' | 'Цейтнот' | 'Обидное поражение';
  priorityScore: number;
}

export interface ProfileAnalyticsReport {
  totalGames: number;
  overall: ColorStats;
  avgOpponentRating: number | null;
  performanceRating: number | null;
  white: ColorStats;
  black: ColorStats;
  timeControls: TimeControlStats[];
  mostPlayedTimeClass: Exclude<TimeControlClass, 'other'>;
  ratingTrend: RatingTrendPoint[];
  whiteOpenings: OpeningPerfRow[];
  blackOpenings: OpeningPerfRow[];
  lossTerminations: LossTerminationSummary;
  lossLengthBuckets: LossLengthBucket[];
  last10: Array<'win' | 'draw' | 'loss'>;
  longestWinStreak: number;
  longestLossStreak: number;
  tilt: TiltAnalysis;
  insights: ProfileInsight[];
  priorityGames: PriorityReviewGame[];
}

const TIME_CONTROL_LABELS: Record<Exclude<TimeControlClass, 'other'>, string> = {
  bullet: 'Пуля',
  blitz: 'Блиц',
  rapid: 'Рапид',
  classical: 'Классика',
};

function getPlayedAtMs(game: ExternalGame): number {
  if (typeof game.playedAt === 'number' && Number.isFinite(game.playedAt)) {
    return game.playedAt;
  }
  const parsed = Date.parse(game.date);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getMoveCount(game: ExternalGame): number {
  if (typeof game.moveCount === 'number' && game.moveCount > 0) {
    return game.moveCount;
  }
  return Math.ceil(game.movesSan.length / 2);
}

function normalizeTimeControl(raw: string): TimeControlClass {
  if (raw === 'bullet' || raw === 'blitz' || raw === 'rapid' || raw === 'classical') {
    return raw;
  }
  return 'other';
}

function computeColorStats(games: ExternalGame[]): ColorStats {
  const total = games.length;
  if (total === 0) {
    return {
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      winPct: 0,
      drawPct: 0,
      lossPct: 0,
      scorePct: 0,
    };
  }

  let wins = 0;
  let draws = 0;
  let losses = 0;
  for (const g of games) {
    if (g.result === 'win') wins += 1;
    else if (g.result === 'draw') draws += 1;
    else losses += 1;
  }

  return {
    games: total,
    wins,
    draws,
    losses,
    winPct: Math.round((wins / total) * 100),
    drawPct: Math.round((draws / total) * 100),
    lossPct: Math.round((losses / total) * 100),
    scorePct: Math.round(((wins + draws * 0.5) / total) * 100),
  };
}

function normalizeOpeningFamilyName(rawName?: string, eco?: string): string {
  if (rawName && rawName.trim().length > 0) {
    const colonIdx = rawName.indexOf(':');
    const commaIdx = rawName.indexOf(',');
    let cut = rawName.length;
    if (colonIdx > 0) cut = Math.min(cut, colonIdx);
    if (commaIdx > 0) cut = Math.min(cut, commaIdx);
    return rawName.slice(0, cut).trim();
  }
  if (eco) return `Дебют ${eco}`;
  return 'Неизвестный дебют';
}

function matchGambitForgeFamily(
  eco: string | undefined,
  color: 'white' | 'black'
): string | undefined {
  if (!eco) return undefined;
  const upper = eco.toUpperCase();
  if (color === 'white' && /^D[0-6]\d$/.test(upper) && upper >= 'D06') {
    return 'Ферзевый гамбит';
  }
  if (color === 'black' && /^B[2-9]\d$/.test(upper)) {
    return 'Сицилианская защита';
  }
  return undefined;
}

function buildOpeningRows(
  games: ExternalGame[],
  color: 'white' | 'black'
): OpeningPerfRow[] {
  const map = new Map<
    string,
    { name: string; eco?: string; games: ExternalGame[] }
  >();

  for (const g of games) {
    if ((g.userColor ?? 'white') !== color) continue;
    const name = normalizeOpeningFamilyName(g.openingName, g.eco);
    const key = name.toLowerCase();
    const bucket = map.get(key);
    if (bucket) {
      bucket.games.push(g);
      if (!bucket.eco && g.eco) bucket.eco = g.eco;
    } else {
      map.set(key, { name, eco: g.eco, games: [g] });
    }
  }

  const rows: OpeningPerfRow[] = [];
  for (const [key, item] of map.entries()) {
    const stats = computeColorStats(item.games);
    let status: OpeningPerfRow['status'] = 'neutral';
    if (stats.games >= 3 && stats.scorePct >= 60) status = 'strength';
    else if (stats.games >= 3 && stats.scorePct <= 42) status = 'weakness';

    rows.push({
      key,
      name: item.name,
      eco: item.eco,
      color,
      games: stats.games,
      wins: stats.wins,
      draws: stats.draws,
      losses: stats.losses,
      winRate: stats.winPct,
      scorePct: stats.scorePct,
      status,
      gambitForgeFamily: matchGambitForgeFamily(item.eco, color),
    });
  }

  return rows.sort((a, b) => b.games - a.games || b.scorePct - a.scorePct);
}

export function analyzePlayerProfile(
  games: ExternalGame[],
  profile?: ExternalPlayerProfile | null,
  leakGameIds?: Set<string>
): ProfileAnalyticsReport {
  // Sort newest -> oldest for form/streaks, oldest -> newest for trend/tilt
  const chronological = [...games].sort(
    (a, b) => getPlayedAtMs(a) - getPlayedAtMs(b)
  );
  const newestFirst = [...chronological].reverse();

  const overall = computeColorStats(games);
  const whiteGames = games.filter((g) => (g.userColor ?? 'white') === 'white');
  const blackGames = games.filter((g) => g.userColor === 'black');
  const white = computeColorStats(whiteGames);
  const black = computeColorStats(blackGames);

  const oppRatings = games
    .map((g) => g.opponentRating)
    .filter((r): r is number => typeof r === 'number' && r > 0);
  const avgOpponentRating =
    oppRatings.length > 0
      ? Math.round(
          oppRatings.reduce((sum, r) => sum + r, 0) / oppRatings.length
        )
      : null;

  const performanceRating =
    avgOpponentRating !== null && games.length > 0
      ? Math.round(
          avgOpponentRating +
            400 * ((overall.wins + overall.draws * 0.5) / games.length - 0.5)
        )
      : null;

  // Time controls
  const tcOrder: Array<Exclude<TimeControlClass, 'other'>> = [
    'rapid',
    'blitz',
    'bullet',
    'classical',
  ];
  const timeControls: TimeControlStats[] = tcOrder.map((tc) => {
    const tcGames = chronological.filter(
      (g) => normalizeTimeControl(g.timeClass) === tc
    );
    const stats = computeColorStats(tcGames);
    const rated = tcGames
      .map((g) => g.userRating)
      .filter((r): r is number => typeof r === 'number' && r > 0);
    const netRatingDelta =
      rated.length >= 2 ? rated[rated.length - 1] - rated[0] : null;
    const currentRating =
      profile?.ratings?.[tc] ??
      (rated.length > 0 ? rated[rated.length - 1] : null);

    return {
      timeClass: tc,
      label: TIME_CONTROL_LABELS[tc],
      currentRating,
      games: stats.games,
      wins: stats.wins,
      draws: stats.draws,
      losses: stats.losses,
      winPct: stats.winPct,
      netRatingDelta,
    };
  });

  const mostPlayedTc =
    [...timeControls].sort((a, b) => b.games - a.games)[0]?.timeClass ?? 'rapid';

  const ratingTrend: RatingTrendPoint[] = chronological
    .filter((g) => typeof g.userRating === 'number' && g.userRating > 0)
    .map((g) => ({
      gameId: g.id,
      playedAt: getPlayedAtMs(g),
      rating: g.userRating!,
      timeClass: normalizeTimeControl(g.timeClass),
      result: g.result,
      opponent: g.opponentName ?? g.opponent,
    }));

  const whiteOpenings = buildOpeningRows(games, 'white');
  const blackOpenings = buildOpeningRows(games, 'black');

  // Loss terminations
  const lossGames = games.filter((g) => g.result === 'loss');
  let checkmate = 0;
  let resignation = 0;
  let timeout = 0;
  let other = 0;
  for (const g of lossGames) {
    if (g.termination === 'checkmate') checkmate += 1;
    else if (g.termination === 'resignation') resignation += 1;
    else if (g.termination === 'timeout') timeout += 1;
    else other += 1;
  }
  const totalLosses = lossGames.length;
  const timeoutPct =
    totalLosses > 0 ? Math.round((timeout / totalLosses) * 100) : 0;

  // Game length buckets
  const bucketDefs: Array<{
    id: LossLengthBucket['id'];
    label: string;
    match: (moves: number) => boolean;
  }> = [
    {
      id: 'opening',
      label: 'Дебют / ранние ловушки (≤ 20 ходов)',
      match: (m) => m <= 20,
    },
    {
      id: 'middlegame',
      label: 'Миттельшпиль (21–40 ходов)',
      match: (m) => m >= 21 && m <= 40,
    },
    {
      id: 'endgame',
      label: 'Эндшпиль (41+ ходов)',
      match: (m) => m >= 41,
    },
  ];

  const lossLengthBuckets: LossLengthBucket[] = bucketDefs.map((b) => {
    const bucketTotal = games.filter((g) => b.match(getMoveCount(g))).length;
    const bucketLosses = lossGames.filter((g) => b.match(getMoveCount(g))).length;
    return {
      id: b.id,
      label: b.label,
      losses: bucketLosses,
      totalGames: bucketTotal,
      lossPctOfLosses:
        totalLosses > 0 ? Math.round((bucketLosses / totalLosses) * 100) : 0,
    };
  });

  // Streaks & last 10
  const last10 = newestFirst.slice(0, 10).map((g) => g.result);
  let longestWinStreak = 0;
  let longestLossStreak = 0;
  let curWin = 0;
  let curLoss = 0;
  for (const g of chronological) {
    if (g.result === 'win') {
      curWin += 1;
      curLoss = 0;
      longestWinStreak = Math.max(longestWinStreak, curWin);
    } else if (g.result === 'loss') {
      curLoss += 1;
      curWin = 0;
      longestLossStreak = Math.max(longestLossStreak, curLoss);
    } else {
      curWin = 0;
      curLoss = 0;
    }
  }

  // Tilt detection: games started <= 30 min after a loss
  const postLossGamesArr: ExternalGame[] = [];
  const freshGamesArr: ExternalGame[] = [];
  for (let i = 0; i < chronological.length; i += 1) {
    const g = chronological[i];
    if (i === 0) {
      freshGamesArr.push(g);
      continue;
    }
    const prev = chronological[i - 1];
    const gapMs = getPlayedAtMs(g) - getPlayedAtMs(prev);
    if (prev.result === 'loss' && gapMs >= 0 && gapMs <= 30 * 60_000) {
      postLossGamesArr.push(g);
    } else {
      freshGamesArr.push(g);
    }
  }

  const postLossStats = computeColorStats(postLossGamesArr);
  const freshStats = computeColorStats(freshGamesArr);
  const scoreDropPct =
    postLossGamesArr.length > 0 && freshGamesArr.length > 0
      ? freshStats.scorePct - postLossStats.scorePct
      : 0;

  let tiltRisk: TiltAnalysis['tiltRisk'] = 'low';
  if (postLossGamesArr.length >= 3 && scoreDropPct >= 18) {
    tiltRisk = 'high';
  } else if (postLossGamesArr.length >= 3 && scoreDropPct >= 12) {
    tiltRisk = 'moderate';
  }

  const tilt: TiltAnalysis = {
    postLossGames: postLossGamesArr.length,
    postLossScorePct:
      postLossGamesArr.length > 0 ? postLossStats.scorePct : null,
    freshGames: freshGamesArr.length,
    freshScorePct: freshGamesArr.length > 0 ? freshStats.scorePct : null,
    scoreDropPct,
    tiltRisk,
  };

  // Russian Coach Insights
  const insights: ProfileInsight[] = [];
  if (games.length > 0) {
    if (white.games >= 4 && black.games >= 4) {
      const diff = white.scorePct - black.scorePct;
      if (Math.abs(diff) >= 12) {
        const weaker = diff > 0 ? 'чёрными' : 'белыми';
        const strongerScore = diff > 0 ? white.scorePct : black.scorePct;
        const weakerScore = diff > 0 ? black.scorePct : white.scorePct;
        insights.push({
          id: 'color-imbalance',
          severity: 'warning',
          title: `Дисбаланс по цвету: слабее играете ${weaker}`,
          detail: `Результат ${weaker} — ${weakerScore}% очков против ${strongerScore}% другим цветом. Стоит подтянуть дебютный репертуар за ${weaker}.`,
        });
      }
    }

    if (totalLosses >= 4 && timeoutPct >= 28) {
      insights.push({
        id: 'timeout-losses',
        severity: 'warning',
        title: `Много поражений по времени (${timeoutPct}% от всех проигрышей)`,
        detail: `${timeout} из ${totalLosses} поражений случились из-за просрочки времени. Поможет «Блиц-интуиция (60с)» для автоматизма в дебюте.`,
      });
    }

    const earlyBucket = lossLengthBuckets.find((b) => b.id === 'opening');
    if (earlyBucket && totalLosses >= 4 && earlyBucket.lossPctOfLosses >= 30) {
      insights.push({
        id: 'early-losses',
        severity: 'warning',
        title: `Частые ранние поражения (${earlyBucket.lossPctOfLosses}% до 20-го хода)`,
        detail: `${earlyBucket.losses} поражений произошли уже в дебюте или раннем миттельшпиле. Проверьте эти партии в «Разборе партии».`,
      });
    }

    if (tilt.tiltRisk !== 'low') {
      insights.push({
        id: 'tilt-warning',
        severity: 'warning',
        title:
          tilt.tiltRisk === 'high'
            ? 'Обнаружен высокий риск тильта после поражений'
            : 'Умеренный спад после поражений (тильт)',
        detail: `В партиях, начатых в течение 30 минут после проигрыша (${tilt.postLossGames} игр), вы набираете ${tilt.postLossScorePct}% вместо обычных ${tilt.freshScorePct}%. Делайте паузу 5–10 минут после поражения.`,
      });
    }

    const allOpenings = [...whiteOpenings, ...blackOpenings];
    const bestOpening = allOpenings
      .filter((o) => o.status === 'strength')
      .sort((a, b) => b.scorePct - a.scorePct || b.games - a.games)[0];
    if (bestOpening) {
      insights.push({
        id: 'top-opening',
        severity: 'strength',
        title: `Сильное оружие: ${bestOpening.name} (${
          bestOpening.color === 'white' ? 'белыми' : 'чёрными'
        })`,
        detail: `Отличный результат — ${bestOpening.scorePct}% очков в ${bestOpening.games} партиях (${bestOpening.wins}W/${bestOpening.draws}D/${bestOpening.losses}L).`,
      });
    }

    const worstOpening = allOpenings
      .filter((o) => o.status === 'weakness')
      .sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)[0];
    if (worstOpening) {
      insights.push({
        id: 'worst-opening',
        severity: 'tip',
        title: `Зона роста: ${worstOpening.name} (${
          worstOpening.color === 'white' ? 'белыми' : 'чёрными'
        })`,
        detail: `Всего ${worstOpening.scorePct}% очков в ${worstOpening.games} партиях. Разберите ключевые поражения в этом дебюте.`,
      });
    }

    if (insights.length === 0) {
      insights.push({
        id: 'balanced-profile',
        severity: 'tip',
        title: 'Сбалансированный профиль игры',
        detail: `Общая результативность ${overall.scorePct}% по ${overall.games} партиям без резких перекосов по цвету или цейтнотам. Откройте любую проигранную партию для поиска точечных улучшений.`,
      });
    }
  }

  // Priority Review Queue (top 5)
  const priorityGames: PriorityReviewGame[] = lossGames
    .map((g) => {
      const moves = getMoveCount(g);
      const hasLeak = Boolean(leakGameIds?.has(g.id));
      let score = 10;
      let reasonTag: PriorityReviewGame['reasonTag'] = 'Обидное поражение';

      if (hasLeak) {
        score += 45;
        reasonTag = 'Пробоина в дебюте';
      } else if (moves <= 25) {
        score += 35 + (25 - moves);
        reasonTag = 'Быстрое поражение';
      } else if (g.termination === 'timeout') {
        score += 20;
        reasonTag = 'Цейтнот';
      }

      if (
        typeof g.userRating === 'number' &&
        typeof g.opponentRating === 'number' &&
        Math.abs(g.userRating - g.opponentRating) <= 120
      ) {
        score += 12;
      }

      return { game: g, reasonTag, priorityScore: score };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 5);

  return {
    totalGames: games.length,
    overall,
    avgOpponentRating,
    performanceRating,
    white,
    black,
    timeControls,
    mostPlayedTimeClass: mostPlayedTc,
    ratingTrend,
    whiteOpenings,
    blackOpenings,
    lossTerminations: {
      totalLosses,
      checkmate,
      resignation,
      timeout,
      other,
      timeoutPct,
    },
    lossLengthBuckets,
    last10,
    longestWinStreak,
    longestLossStreak,
    tilt,
    insights: insights.slice(0, 4),
    priorityGames,
  };
}
