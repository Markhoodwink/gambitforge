import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import {
  createEmptyProfile,
  isValidProgressRecord,
  isValidUserProfile,
  mergeServerProfiles,
  mergeServerProgressMaps,
  type ProgressMap,
  type UserProfile,
} from './merge.js';
import {
  ExternalGamesError,
  fetchExternalProfileAndGames,
  fetchExternalQueenGambitGames,
  fetchLichessGamePgn,
  type ExternalPlatform,
} from './externalGames.js';
import {
  createAuthMiddleware,
  createRateLimiter,
  generateSessionToken,
  hashPassword,
  validatePassword,
  validateUsername,
  verifyPassword,
  type AuthedRequest,
} from './auth.js';
import { AtomicFileStore } from './store.js';

export interface CreateAppOptions {
  dataPath?: string;
  maxUsers?: number;
  distDir?: string;
  rateLimitMax?: number;
}

export function createApp(options: CreateAppOptions = {}): {
  app: Express;
  store: AtomicFileStore;
} {
  const app = express();
  const store = new AtomicFileStore(options.dataPath);
  const maxUsers =
    options.maxUsers ?? (Number(process.env.MAX_USERS) || 15);
  const distDir =
    options.distDir ?? path.join(process.cwd(), 'dist');

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.rateLimitMax ?? 20,
  });

  const requireAuth = createAuthMiddleware(store);

  app.get('/api/health', async (_req, res) => {
    const db = await store.read();
    res.json({
      ok: true,
      usersCount: Object.keys(db.users).length,
    });
  });

  app.post('/api/auth/register', authRateLimiter, async (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const usernameErr = validateUsername(body?.username);
    if (usernameErr) {
      res.status(400).json({ error: usernameErr });
      return;
    }
    const passwordErr = validatePassword(body?.password);
    if (passwordErr) {
      res.status(400).json({ error: passwordErr });
      return;
    }

    const username = (body!.username as string).trim();
    const usernameLower = username.toLowerCase();
    const password = body!.password as string;

    const outcome = await store.mutate((db) => {
      const existingUsers = Object.values(db.users);
      if (existingUsers.some((u) => u.usernameLower === usernameLower)) {
        return { status: 409 as const, error: 'Этот логин уже занят.' };
      }

      if (existingUsers.length >= maxUsers) {
        return {
          status: 403 as const,
          error: 'Достигнут лимит регистраций на сервере.',
        };
      }

      const now = new Date().toISOString();
      const userId = randomUUID();
      const { salt, hash } = hashPassword(password);
      const token = generateSessionToken();

      db.users[userId] = {
        id: userId,
        username,
        usernameLower,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
      };

      db.sessions[token] = {
        token,
        userId,
        createdAt: now,
        lastUsedAt: now,
      };

      return {
        status: 201 as const,
        token,
        user: { id: userId, username },
      };
    });

    if (outcome.status !== 201) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.status(201).json({
      token: outcome.token,
      user: outcome.user,
      progress: null,
    });
  });

  app.post('/api/auth/login', authRateLimiter, async (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    if (
      typeof body?.username !== 'string' ||
      typeof body?.password !== 'string'
    ) {
      res.status(400).json({ error: 'Укажите логин и пароль.' });
      return;
    }

    const usernameLower = body.username.trim().toLowerCase();
    const password = body.password;

    const outcome = await store.mutate((db) => {
      const user = Object.values(db.users).find(
        (u) => u.usernameLower === usernameLower
      );
      if (
        !user ||
        !verifyPassword(password, user.passwordSalt, user.passwordHash)
      ) {
        return { status: 401 as const, error: 'Неверный логин или пароль.' };
      }

      const now = new Date().toISOString();
      const token = generateSessionToken();
      db.sessions[token] = {
        token,
        userId: user.id,
        createdAt: now,
        lastUsedAt: now,
      };

      return {
        status: 200 as const,
        token,
        user: { id: user.id, username: user.username },
        progress: db.progress[user.id] ?? null,
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    res.json({
      token: outcome.token,
      user: outcome.user,
      progress: outcome.progress,
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({
      user: {
        id: req.authUser!.id,
        username: req.authUser!.username,
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthedRequest, res) => {
    const token = req.authUser!.token;
    await store.mutate((db) => {
      delete db.sessions[token];
    });
    res.json({ ok: true });
  });

  app.get('/api/progress', requireAuth, async (req: AuthedRequest, res) => {
    const db = await store.read();
    const progress = db.progress[req.authUser!.id] ?? null;
    res.json({ progress });
  });

  app.put('/api/progress', requireAuth, async (req: AuthedRequest, res) => {
    const body = req.body as
      | { payload?: unknown; clientUpdatedAt?: unknown; replace?: unknown }
      | undefined;

    if (!body || !body.payload || typeof body.payload !== 'object') {
      res.status(400).json({ error: 'Некорректные данные прогресса.' });
      return;
    }

    const rawEntries = Object.entries(body.payload as Record<string, unknown>);
    const validatedPayload: ProgressMap = {};
    for (const [nodeId, rec] of rawEntries) {
      if (!isValidProgressRecord(rec, nodeId)) {
        res.status(400).json({
          error: `Некорректная запись карточки (${nodeId}).`,
        });
        return;
      }
      validatedPayload[nodeId] = rec;
    }

    const replace = body.replace === true;
    const userId = req.authUser!.id;

    const saved = await store.mutate((db) => {
      const existing = db.progress[userId];
      const nextPayload = replace
        ? validatedPayload
        : mergeServerProgressMaps(validatedPayload, existing?.payload ?? {});
      const nextRevision = (existing?.revision ?? 0) + 1;
      const updatedAt = new Date().toISOString();

      db.progress[userId] = {
        version: 2,
        updatedAt,
        revision: nextRevision,
        payload: nextPayload,
      };

      return db.progress[userId];
    });

    res.json({
      updatedAt: saved.updatedAt,
      revision: saved.revision,
      payload: saved.payload,
    });
  });

  app.get('/api/profile', requireAuth, async (req: AuthedRequest, res) => {
    const db = await store.read();
    const profile = db.profiles[req.authUser!.id] ?? null;
    res.json({ profile });
  });

  app.put('/api/profile', requireAuth, async (req: AuthedRequest, res) => {
    const body = req.body as { profile?: unknown } | undefined;
    if (!body || !isValidUserProfile(body.profile)) {
      res.status(400).json({ error: 'Некорректные данные профиля.' });
      return;
    }

    const incoming = body.profile as UserProfile;
    const userId = req.authUser!.id;

    const saved = await store.mutate((db) => {
      const existing = db.profiles[userId];
      const merged = mergeServerProfiles(
        incoming,
        existing ?? createEmptyProfile()
      );
      db.profiles[userId] = merged;
      return merged;
    });

    res.json({ profile: saved });
  });

  app.get('/api/external/games', authRateLimiter, async (req, res) => {
    const platformRaw = String(req.query.platform ?? '').toLowerCase();
    const username = String(req.query.username ?? '');
    const limit = Number(req.query.limit ?? 60) || 60;

    if (platformRaw !== 'lichess' && platformRaw !== 'chesscom') {
      res.status(400).json({ error: 'Укажите платформу: lichess или chesscom.' });
      return;
    }

    try {
      const result = await fetchExternalQueenGambitGames(
        platformRaw as ExternalPlatform,
        username,
        limit
      );
      res.json(result);
    } catch (err) {
      if (err instanceof ExternalGamesError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Не удалось загрузить партии.' });
    }
  });

  app.get('/api/games/profile', authRateLimiter, async (req, res) => {
    const platformRaw = String(req.query.platform ?? '').toLowerCase();
    const username = String(req.query.username ?? '');
    const limit = Number(req.query.limit ?? 60) || 60;

    if (platformRaw !== 'lichess' && platformRaw !== 'chesscom') {
      res.status(400).json({ error: 'Укажите платформу: lichess или chesscom.' });
      return;
    }

    try {
      const result = await fetchExternalProfileAndGames(
        platformRaw as ExternalPlatform,
        username,
        limit
      );
      res.json(result);
    } catch (err) {
      if (err instanceof ExternalGamesError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Не удалось загрузить профиль и партии.' });
    }
  });

  app.get('/api/games/lichess-pgn', authRateLimiter, async (req, res) => {
    const gameId = String(req.query.id ?? '');
    try {
      const pgn = await fetchLichessGamePgn(gameId);
      res.json({ pgn });
    } catch (err) {
      if (err instanceof ExternalGamesError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Не удалось загрузить PGN партии.' });
    }
  });

  if (existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js')) {
            res.setHeader(
              'Cache-Control',
              'no-cache, no-store, must-revalidate'
            );
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader(
              'Content-Type',
              'application/manifest+json; charset=utf-8'
            );
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(path.join(distDir, 'index.html'));
        return;
      }
      next();
    });
  }

  return { app, store };
}
