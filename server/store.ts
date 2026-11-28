import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ProgressMap, UserProfile } from './merge.js';

export interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

export interface StoredSession {
  token: string;
  userId: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface StoredUserProgress {
  version: 2;
  updatedAt: string;
  revision: number;
  payload: ProgressMap;
}

export interface DatabaseSchema {
  users: Record<string, StoredUser>;
  sessions: Record<string, StoredSession>;
  progress: Record<string, StoredUserProgress>;
  profiles: Record<string, UserProfile>;
}

const SESSION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

function createEmptyDb(): DatabaseSchema {
  return {
    users: {},
    sessions: {},
    progress: {},
    profiles: {},
  };
}

export class AtomicFileStore {
  private readonly dbPath: string;
  private cache: DatabaseSchema | null = null;
  private writeMutex: Promise<void> = Promise.resolve();

  constructor(dbPath?: string) {
    this.dbPath =
      dbPath ||
      process.env.DATA_PATH ||
      path.join(process.cwd(), 'server', 'data', 'db.json');
  }

  private async ensureLoaded(): Promise<DatabaseSchema> {
    if (this.cache) return this.cache;

    const dir = path.dirname(this.dbPath);
    await mkdir(dir, { recursive: true });

    try {
      const raw = await readFile(this.dbPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      this.cache = {
        users: parsed.users ?? {},
        sessions: parsed.sessions ?? {},
        progress: parsed.progress ?? {},
        profiles: parsed.profiles ?? {},
      };
    } catch {
      this.cache = createEmptyDb();
      await this.flushAtomic(this.cache);
    }

    return this.cache;
  }

  private async flushAtomic(db: DatabaseSchema): Promise<void> {
    const dir = path.dirname(this.dbPath);
    await mkdir(dir, { recursive: true });
    const tmpPath = `${this.dbPath}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 8)}.tmp`;
    await writeFile(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    await rename(tmpPath, this.dbPath);
  }

  async read(): Promise<DatabaseSchema> {
    await this.writeMutex;
    return this.ensureLoaded();
  }

  async mutate<T>(fn: (db: DatabaseSchema) => T | Promise<T>): Promise<T> {
    let result!: T;
    const next = this.writeMutex.then(async () => {
      const db = await this.ensureLoaded();
      const nowMs = Date.now();

      // Prune expired sessions (> 90 days)
      for (const [token, sess] of Object.entries(db.sessions)) {
        const createdMs = Date.parse(sess.createdAt);
        if (!Number.isFinite(createdMs) || nowMs - createdMs > SESSION_MAX_AGE_MS) {
          delete db.sessions[token];
        }
      }

      result = await fn(db);
      await this.flushAtomic(db);
    });

    this.writeMutex = next.then(
      () => undefined,
      () => undefined
    );

    await next;
    return result;
  }
}
