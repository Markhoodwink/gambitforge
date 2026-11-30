import { Chess } from 'chess.js';

export type ExternalPlatform = 'lichess' | 'chesscom';
export type PlayerColor = 'white' | 'black';

export type GameTermination =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'draw'
  | 'abandoned'
  | 'other';

export interface ExternalRatings {
  bullet?: number;
  blitz?: number;
  rapid?: number;
  classical?: number;
}

export interface ExternalPlayerProfile {
  username: string;
  platform: ExternalPlatform;
  ratings: ExternalRatings;
  avatarUrl?: string;
}

export interface ExternalGame {
  id: string;
  platform: ExternalPlatform;
  url: string;
  date: string;
  opponent: string;
  opponentName?: string;
  opponentRating: number | null;
  userRating?: number;
  timeClass: string;
  result: 'win' | 'draw' | 'loss';
  termination?: GameTermination;
  userColor: PlayerColor;
  eco?: string;
  openingName?: string;
  playedAt?: number;
  moveCount?: number;
  platformAccuracy?: number;
  movesSan: string[];
}

export class ExternalGamesError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function parsePgnMoves(pgn: string): string[] {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
    return chess.history();
  } catch {
    return [];
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ExternalGamesError(
        'Превышено время ожидания ответа от сервера.',
        504
      );
    }
    throw new ExternalGamesError(
      'Не удалось подключиться к внешнему серверу.',
      502
    );
  } finally {
    clearTimeout(timer);
  }
}

interface LichessGameJson {
  id?: string;
  speed?: string;
  status?: string;
  createdAt?: number;
  winner?: 'white' | 'black';
  moves?: string;
  pgn?: string;
  opening?: { eco?: string; name?: string };
  players?: {
    white?: {
      user?: { name?: string };
      rating?: number;
      analysis?: { accuracy?: number };
    };
    black?: {
      user?: { name?: string };
      rating?: number;
      analysis?: { accuracy?: number };
    };
  };
}

function mapLichessTermination(
  status: string | undefined,
  result: 'win' | 'draw' | 'loss'
): GameTermination {
  if (result === 'draw') return 'draw';
  if (status === 'mate') return 'checkmate';
  if (status === 'resign') return 'resignation';
  if (status === 'outoftime') return 'timeout';
  if (status === 'timeout') return 'abandoned';
  return 'other';
}

function normalizeTimeClass(raw: string | undefined): string {
  if (raw === 'bullet' || raw === 'ultraBullet') return 'bullet';
  if (raw === 'blitz') return 'blitz';
  if (raw === 'rapid') return 'rapid';
  if (raw === 'classical' || raw === 'correspondence' || raw === 'daily') {
    return 'classical';
  }
  return 'other';
}

async function fetchLichessGames(
  username: string,
  limit: number
): Promise<{ games: ExternalGame[]; totalScanned: number }> {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(
    username
  )}?max=${limit}&perfType=bullet,blitz,rapid,classical&opening=true&pgnInJson=true&accuracy=true`;

  const res = await fetchWithTimeout(url, {
    headers: {
      Accept: 'application/x-ndjson',
      'User-Agent': 'GambitForge/1.0',
    },
  });

  if (res.status === 404) {
    throw new ExternalGamesError('Игрок не найден на Lichess.', 404);
  }
  if (res.status === 429) {
    throw new ExternalGamesError(
      'Слишком много запросов к Lichess, попробуйте через минуту.',
      429
    );
  }
  if (!res.ok) {
    throw new ExternalGamesError(
      `Ошибка Lichess API (${res.status}).`,
      502
    );
  }

  const text = await res.text();
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const lowerUser = username.toLowerCase();
  const games: ExternalGame[] = [];
  for (const line of lines) {
    let raw: LichessGameJson;
    try {
      raw = JSON.parse(line) as LichessGameJson;
    } catch {
      continue;
    }

    const movesSan = raw.moves
      ? raw.moves.trim().split(/\s+/).filter(Boolean)
      : raw.pgn
        ? parsePgnMoves(raw.pgn)
        : [];

    if (movesSan.length < 4) continue;

    const isBlack =
      raw.players?.black?.user?.name?.toLowerCase() === lowerUser;
    const userColor: PlayerColor = isBlack ? 'black' : 'white';
    const userPlayer = isBlack ? raw.players?.black : raw.players?.white;
    const oppPlayer = isBlack ? raw.players?.white : raw.players?.black;

    const id = raw.id ?? `lichess-${games.length}`;
    const result: 'win' | 'draw' | 'loss' = !raw.winner
      ? 'draw'
      : raw.winner === userColor
        ? 'win'
        : 'loss';
    const playedAt = raw.createdAt ?? Date.now();
    const oppName = oppPlayer?.user?.name ?? 'Аноним';

    games.push({
      id,
      platform: 'lichess',
      url: `https://lichess.org/${id}`,
      date: new Date(playedAt).toISOString(),
      opponent: oppName,
      opponentName: oppName,
      opponentRating: oppPlayer?.rating ?? null,
      userRating: userPlayer?.rating,
      timeClass: normalizeTimeClass(raw.speed),
      result,
      termination: mapLichessTermination(raw.status, result),
      userColor,
      eco: raw.opening?.eco,
      openingName: raw.opening?.name,
      playedAt,
      moveCount: Math.ceil(movesSan.length / 2),
      platformAccuracy: userPlayer?.analysis?.accuracy,
      movesSan,
    });
  }

  return { games, totalScanned: lines.length };
}

interface ChessComGame {
  url?: string;
  pgn?: string;
  end_time?: number;
  time_class?: string;
  rules?: string;
  accuracies?: { white?: number; black?: number };
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
}

function mapChessComWhiteResult(res: string | undefined): 'win' | 'draw' | 'loss' {
  if (res === 'win') return 'win';
  if (
    res === 'checkmated' ||
    res === 'timeout' ||
    res === 'resigned' ||
    res === 'abandoned' ||
    res === 'lose'
  ) {
    return 'loss';
  }
  return 'draw';
}

function mapChessComTermination(
  userRes: string | undefined,
  oppRes: string | undefined,
  result: 'win' | 'draw' | 'loss'
): GameTermination {
  if (result === 'draw') return 'draw';
  const relevant = result === 'win' ? oppRes : userRes;
  if (relevant === 'checkmated') return 'checkmate';
  if (relevant === 'resigned') return 'resignation';
  if (relevant === 'timeout') return 'timeout';
  if (relevant === 'abandoned') return 'abandoned';
  return 'other';
}

function extractPgnTag(pgn: string, tag: string): string | undefined {
  const m = new RegExp(`\\[${tag}\\s+"([^"]*)"\\]`).exec(pgn);
  return m?.[1]?.trim() || undefined;
}

function extractChessComOpeningFromEcoUrl(ecoUrl?: string): string | undefined {
  if (!ecoUrl) return undefined;
  const slug = ecoUrl.split('/').filter(Boolean).at(-1);
  if (!slug) return undefined;
  return slug
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .slice(0, 64);
}

async function fetchChessComGames(
  username: string,
  limit: number
): Promise<{ games: ExternalGame[]; totalScanned: number }> {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'GambitForge/1.0 (https://chess.mark-kun.ru)',
  };

  const archivesUrl = `https://api.chess.com/pub/player/${encodeURIComponent(
    username.toLowerCase()
  )}/games/archives`;

  const archivesRes = await fetchWithTimeout(archivesUrl, { headers });
  if (archivesRes.status === 404) {
    throw new ExternalGamesError('Игрок не найден на Chess.com.', 404);
  }
  if (archivesRes.status === 429) {
    throw new ExternalGamesError(
      'Слишком много запросов к Chess.com, попробуйте через минуту.',
      429
    );
  }
  if (!archivesRes.ok) {
    throw new ExternalGamesError(
      `Ошибка Chess.com API (${archivesRes.status}).`,
      502
    );
  }

  const archivesJson = (await archivesRes.json()) as { archives?: string[] };
  const recentArchives = (archivesJson.archives ?? []).slice(-4).reverse();

  const lowerUser = username.toLowerCase();
  const games: ExternalGame[] = [];
  let totalScanned = 0;

  for (const archiveUrl of recentArchives) {
    if (totalScanned >= limit) break;
    const monthRes = await fetchWithTimeout(archiveUrl, { headers });
    if (!monthRes.ok) continue;

    const monthData = (await monthRes.json()) as { games?: ChessComGame[] };
    const monthGames = (monthData.games ?? []).slice().reverse();

    for (const g of monthGames) {
      if (totalScanned >= limit) break;
      if (g.rules && g.rules !== 'chess') continue;
      const isWhite = g.white?.username?.toLowerCase() === lowerUser;
      const isBlack = g.black?.username?.toLowerCase() === lowerUser;
      if (!isWhite && !isBlack) continue;

      totalScanned += 1;
      if (!g.pgn) continue;
      const movesSan = parsePgnMoves(g.pgn);
      if (movesSan.length < 4) continue;

      const userColor: PlayerColor = isWhite ? 'white' : 'black';
      const userObj = isWhite ? g.white : g.black;
      const oppObj = isWhite ? g.black : g.white;

      const gameId =
        g.url?.split('/').filter(Boolean).at(-1) ?? `chesscom-${games.length}`;
      const result = mapChessComWhiteResult(userObj?.result);
      const playedAt = g.end_time ? g.end_time * 1000 : Date.now();
      const oppName = oppObj?.username ?? 'Соперник';
      const eco = extractPgnTag(g.pgn, 'ECO');
      const openingName =
        extractPgnTag(g.pgn, 'Opening') ??
        extractChessComOpeningFromEcoUrl(extractPgnTag(g.pgn, 'ECOUrl'));

      games.push({
        id: gameId,
        platform: 'chesscom',
        url: g.url ?? 'https://www.chess.com',
        date: new Date(playedAt).toISOString(),
        opponent: oppName,
        opponentName: oppName,
        opponentRating: oppObj?.rating ?? null,
        userRating: userObj?.rating,
        timeClass: normalizeTimeClass(g.time_class),
        result,
        termination: mapChessComTermination(
          userObj?.result,
          oppObj?.result,
          result
        ),
        userColor,
        eco,
        openingName,
        playedAt,
        moveCount: Math.ceil(movesSan.length / 2),
        platformAccuracy:
          userColor === 'white' ? g.accuracies?.white : g.accuracies?.black,
        movesSan,
      });
    }
  }

  return { games, totalScanned };
}

export async function fetchExternalPlayerProfile(
  platform: ExternalPlatform,
  username: string
): Promise<ExternalPlayerProfile> {
  const cleanUser = username.trim();
  if (platform === 'lichess') {
    const res = await fetchWithTimeout(
      `https://lichess.org/api/user/${encodeURIComponent(cleanUser)}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GambitForge/1.0',
        },
      }
    );
    if (!res.ok) {
      return { username: cleanUser, platform, ratings: {} };
    }
    const data = (await res.json()) as {
      username?: string;
      perfs?: {
        bullet?: { rating?: number };
        blitz?: { rating?: number };
        rapid?: { rating?: number };
        classical?: { rating?: number };
      };
    };
    return {
      username: data.username ?? cleanUser,
      platform,
      ratings: {
        bullet: data.perfs?.bullet?.rating,
        blitz: data.perfs?.blitz?.rating,
        rapid: data.perfs?.rapid?.rating,
        classical: data.perfs?.classical?.rating,
      },
    };
  }

  const headers = {
    Accept: 'application/json',
    'User-Agent': 'GambitForge/1.0 (https://chess.mark-kun.ru)',
  };
  const [statsRes, profileRes] = await Promise.all([
    fetchWithTimeout(
      `https://api.chess.com/pub/player/${encodeURIComponent(
        cleanUser.toLowerCase()
      )}/stats`,
      { headers }
    ).catch(() => null),
    fetchWithTimeout(
      `https://api.chess.com/pub/player/${encodeURIComponent(
        cleanUser.toLowerCase()
      )}`,
      { headers }
    ).catch(() => null),
  ]);

  const statsJson = statsRes?.ok
    ? ((await statsRes.json()) as {
        chess_bullet?: { last?: { rating?: number } };
        chess_blitz?: { last?: { rating?: number } };
        chess_rapid?: { last?: { rating?: number } };
        chess_daily?: { last?: { rating?: number } };
      })
    : {};
  const profileJson = profileRes?.ok
    ? ((await profileRes.json()) as { username?: string; avatar?: string })
    : {};

  return {
    username: profileJson.username ?? cleanUser,
    platform,
    avatarUrl: profileJson.avatar,
    ratings: {
      bullet: statsJson.chess_bullet?.last?.rating,
      blitz: statsJson.chess_blitz?.last?.rating,
      rapid: statsJson.chess_rapid?.last?.rating,
      classical: statsJson.chess_daily?.last?.rating,
    },
  };
}

export async function fetchExternalQueenGambitGames(
  platform: ExternalPlatform,
  username: string,
  limit = 60
): Promise<{ games: ExternalGame[]; totalScanned: number }> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const cleanUser = username.trim();
  if (!/^[a-zA-Z0-9_-]{2,32}$/.test(cleanUser)) {
    throw new ExternalGamesError(
      'Некорректное имя игрока. Используйте 2–32 латинских символа, цифры, _ или -.',
      400
    );
  }

  if (platform === 'lichess') {
    return fetchLichessGames(cleanUser, safeLimit);
  }
  return fetchChessComGames(cleanUser, safeLimit);
}

export async function fetchExternalProfileAndGames(
  platform: ExternalPlatform,
  username: string,
  limit = 60
): Promise<{
  profile: ExternalPlayerProfile;
  games: ExternalGame[];
  totalScanned: number;
}> {
  const cleanUser = username.trim();
  if (!/^[a-zA-Z0-9_-]{2,32}$/.test(cleanUser)) {
    throw new ExternalGamesError(
      'Некорректное имя игрока. Используйте 2–32 латинских символа, цифры, _ или -.',
      400
    );
  }

  const [gamesRes, profile] = await Promise.all([
    fetchExternalQueenGambitGames(platform, cleanUser, limit),
    fetchExternalPlayerProfile(platform, cleanUser).catch(() => ({
      username: cleanUser,
      platform,
      ratings: {},
    })),
  ]);

  return {
    profile,
    games: gamesRes.games,
    totalScanned: gamesRes.totalScanned,
  };
}

export async function fetchLichessGamePgn(gameId: string): Promise<string> {
  const cleanId = gameId.trim();
  if (!/^[a-zA-Z0-9]{8,12}$/.test(cleanId)) {
    throw new ExternalGamesError('Некорректный ID партии Lichess.', 400);
  }

  const url = `https://lichess.org/game/export/${encodeURIComponent(
    cleanId
  )}?clocks=false&evals=false&opening=true`;

  const res = await fetchWithTimeout(url, {
    headers: {
      Accept: 'application/x-chess-pgn',
      'User-Agent': 'GambitForge/1.0',
    },
  });

  if (res.status === 404) {
    throw new ExternalGamesError('Партия не найдена на Lichess.', 404);
  }
  if (res.status === 429) {
    throw new ExternalGamesError(
      'Слишком много запросов к Lichess, попробуйте через минуту.',
      429
    );
  }
  if (!res.ok) {
    throw new ExternalGamesError(
      `Ошибка Lichess API (${res.status}).`,
      502
    );
  }

  const pgn = await res.text();
  if (!pgn.trim()) {
    throw new ExternalGamesError('Пустой ответ PGN от Lichess.', 502);
  }
  return pgn;
}
