import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AtomicFileStore } from './store.js';

const USERNAME_REGEX = /^[a-zA-Z0-9а-яА-ЯёЁ_-]{3,24}$/;
const SESSION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export interface AuthedRequest extends Request {
  authUser?: {
    id: string;
    username: string;
    token: string;
  };
}

export function validateUsername(username: unknown): string | null {
  if (typeof username !== 'string') {
    return 'Укажите логин.';
  }
  const trimmed = username.trim();
  if (!USERNAME_REGEX.test(trimmed)) {
    return 'Логин должен содержать от 3 до 24 символов (буквы, цифры, _ или -).';
  }
  return null;
}

export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < 6) {
    return 'Пароль должен содержать минимум 6 символов.';
  }
  if (password.length > 128) {
    return 'Пароль слишком длинный.';
  }
  return null;
}

export function hashPassword(password: string): {
  salt: string;
  hash: string;
} {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): boolean {
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function createRateLimiter({
  windowMs,
  maxRequests,
}: {
  windowMs: number;
  maxRequests: number;
}) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = hits.get(ip);

    if (!existing || now > existing.resetAt) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      res.status(429).json({
        error: 'Слишком много попыток, подождите немного.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

export function createAuthMiddleware(store: AtomicFileStore) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Требуется авторизация.' });
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Недействительный токен сессии.' });
      return;
    }

    const db = await store.read();
    const session = db.sessions[token];
    if (!session) {
      res.status(401).json({ error: 'Сессия не найдена или истекла.' });
      return;
    }

    const createdMs = Date.parse(session.createdAt);
    if (!Number.isFinite(createdMs) || Date.now() - createdMs > SESSION_MAX_AGE_MS) {
      res.status(401).json({ error: 'Срок действия сессии истёк.' });
      return;
    }

    const user = db.users[session.userId];
    if (!user) {
      res.status(401).json({ error: 'Пользователь не найден.' });
      return;
    }

    req.authUser = {
      id: user.id,
      username: user.username,
      token,
    };
    next();
  };
}
