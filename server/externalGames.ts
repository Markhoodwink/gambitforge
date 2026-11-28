import { Chess } from 'chess.js';

export type ExternalPlatform = 'lichess' | 'chesscom';

export interface ExternalGame {
  id: string;
  platform: ExternalPlatform;
  url: string;
  date: string;
  opponent: string;
  opponentRating: number | null;
  timeClass: string;
  result: 'win' | 'draw' | 'loss';
  movesSan: string[];
}

export class ExternalGamesError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function isQueensGambitMoves(movesSan: string[]): boolean {
  return (
    movesSan.length >= 3 &&
    movesSan[0] === 'd4' &&
    movesSan[1] === 'd5' &&
    movesSan[2] === 'c4'
  );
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
  createdAt?: number;
  winner?: 'white' | 'black';
  moves?: string;
  pgn?: string;
  players?: {
    white?: { user?: { name?: string }; rating?: number };
    black?: { user?: { name?: string }; rating?: number };
  };
}

async function fetchLichessGames(
  username: string,
  limit: number
): Promise<{ games: ExternalGame[]; totalScanned: number }> {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(
    username
  )}?color=white&max=${limit}&perfType=blitz,rapid,classical&opening=true&pgnInJson=true`;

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

    if (!isQueensGambitMoves(movesSan)) continue;

    const id = raw.id ?? `lichess-${games.length}`;
    const result: 'win' | 'draw' | 'loss' =
      raw.winner === 'white'
        ? 'win'
        : raw.winner === 'black'
          ? 'loss'
          : 'draw';

    games.push({
      id,
      platform: 'lichess',
      url: `https://lichess.org/${id}`,
      date: raw.createdAt
        ? new Date(raw.createdAt).toISOString()
        : new Date().toISOString(),
      opponent: raw.players?.black?.user?.name ?? 'Аноним',
      opponentRating: raw.players?.black?.rating ?? null,
      timeClass: raw.speed ?? 'rapid',
      result,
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
  const recentArchives = (archivesJson.archives ?? []).slice(-3).reverse();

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
      if (g.white?.username?.toLowerCase() !== lowerUser) continue;

      totalScanned += 1;
      if (!g.pgn) continue;
      const movesSan = parsePgnMoves(g.pgn);
      if (!isQueensGambitMoves(movesSan)) continue;

      const gameId =
        g.url?.split('/').filter(Boolean).at(-1) ?? `chesscom-${games.length}`;

      games.push({
        id: gameId,
        platform: 'chesscom',
        url: g.url ?? 'https://www.chess.com',
        date: g.end_time
          ? new Date(g.end_time * 1000).toISOString()
          : new Date().toISOString(),
        opponent: g.black?.username ?? 'Соперник',
        opponentRating: g.black?.rating ?? null,
        timeClass: g.time_class ?? 'rapid',
        result: mapChessComWhiteResult(g.white?.result),
        movesSan,
      });
    }
  }

  return { games, totalScanned };
}

export async function fetchExternalQueenGambitGames(
  platform: ExternalPlatform,
  username: string,
  limit = 60
): Promise<{ games: ExternalGame[]; totalScanned: number }> {
  const safeLimit = Math.max(10, Math.min(80, Math.floor(limit)));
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
