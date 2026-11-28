import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { createApp } from './app.js';
import { gradeNodeWithFsrs } from '../src/engine/progressStore.js';

describe('Express auth & progress sync API', () => {
  const tempDirs: string[] = [];
  const servers: Array<import('node:http').Server> = [];

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (srv) =>
          new Promise<void>((resolve) => {
            srv.close(() => resolve());
          })
      )
    );
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
    );
  });

  async function startTestServer(maxUsers = 2) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'gambitforge-srv-'));
    tempDirs.push(dir);
    const dataPath = path.join(dir, 'db.json');
    const { app } = createApp({
      dataPath,
      maxUsers,
      distDir: path.join(dir, 'no-dist'),
      rateLimitMax: 100,
    });

    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    servers.push(server);
    const port = (server.address() as AddressInfo).port;
    return `http://127.0.0.1:${port}`;
  }

  it('supports register, login, /api/auth/me, progress PUT/GET, and replace reset', async () => {
    const baseUrl = await startTestServer(5);

    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    expect(health).toEqual({ ok: true, usersCount: 0 });

    // Register
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'GrandMaster', password: 'password123' }),
    });
    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as {
      token: string;
      user: { id: string; username: string };
      progress: unknown;
    };
    expect(regBody.user.username).toBe('GrandMaster');
    expect(regBody.progress).toBeNull();

    // Check /api/auth/me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${regBody.token}` },
    });
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toEqual({ user: regBody.user });

    // Put progress
    const t = new Date('2026-11-28T12:00:00.000Z');
    const prog = gradeNodeWithFsrs({}, 'node-1', Rating.Good, 4500, t).nextProgress;

    const putRes = await fetch(`${baseUrl}/api/progress`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regBody.token}`,
      },
      body: JSON.stringify({ payload: prog, clientUpdatedAt: t.toISOString() }),
    });
    expect(putRes.status).toBe(200);
    const putBody = (await putRes.json()) as { revision: number; payload: typeof prog };
    expect(putBody.revision).toBe(1);
    expect(putBody.payload['node-1']?.attempts).toBe(1);

    // Login from second device (case-insensitive)
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'grandmaster', password: 'password123' }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as {
      token: string;
      progress: { payload: typeof prog } | null;
    };
    expect(loginBody.progress?.payload['node-1']?.attempts).toBe(1);

    // Get progress
    const getRes = await fetch(`${baseUrl}/api/progress`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      progress: { payload: typeof prog };
    };
    expect(getBody.progress.payload['node-1']?.avgLatencyMs).toBe(4500);

    // Explicit reset with replace: true
    const resetRes = await fetch(`${baseUrl}/api/progress`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ payload: {}, replace: true }),
    });
    expect(resetRes.status).toBe(200);
    const resetBody = (await resetRes.json()) as {
      revision: number;
      payload: Record<string, unknown>;
    };
    expect(resetBody.revision).toBe(2);
    expect(resetBody.payload).toEqual({});
  });

  it('enforces 401 on wrong password, 409 on duplicate username, and 403 on MAX_USERS', async () => {
    const baseUrl = await startTestServer(1);

    const r1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Alice', password: 'secretpassword' }),
    });
    expect(r1.status).toBe(201);

    const badPass = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Alice', password: 'wrongpassword' }),
    });
    expect(badPass.status).toBe(401);

    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'secretpassword' }),
    });
    expect(dup.status).toBe(409);

    const overLimit = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Bob', password: 'secretpassword' }),
    });
    expect(overLimit.status).toBe(403);
  });
});
