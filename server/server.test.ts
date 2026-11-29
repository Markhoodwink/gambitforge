import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { createApp } from './app.js';
import { createEmptyProfile } from './merge.js';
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

  it('merges /api/profile cleanly and loads legacy db.json lacking profiles field', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'gambitforge-legacy-'));
    tempDirs.push(dir);
    const dataPath = path.join(dir, 'db.json');

    // Simulate Sprint 5 db.json with no "profiles" key
    await writeFile(
      dataPath,
      JSON.stringify({
        users: {},
        sessions: {},
        progress: {},
      }),
      'utf8'
    );

    const { app } = createApp({
      dataPath,
      maxUsers: 5,
      distDir: path.join(dir, 'no-dist'),
      rateLimitMax: 100,
    });

    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    servers.push(server);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'LegacyUser', password: 'password123' }),
    });
    expect(regRes.status).toBe(201);
    const { token } = (await regRes.json()) as { token: string };

    // Initial GET /api/profile should return null cleanly
    const get1 = await fetch(`${baseUrl}/api/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(get1.status).toBe(200);
    expect(await get1.json()).toEqual({ profile: null });

    // First PUT profile from PC (legacy shape without dailyNewLimit/newLearned/extraNewByDate)
    const profA = {
      updatedAt: '2026-11-28T10:00:00.000Z',
      blitzBestScore: 140,
      dailyGoal: 15,
      linkedAccounts: {},
      notes: {
        node1: { text: 'Старая заметка', updatedAt: '2026-11-28T10:00:00.000Z' },
      },
      dailyStats: {
        '2026-11-28': { reviews: 8, correct: 7, sparringGames: 1, blitzRuns: 0 },
      },
    };
    const put1 = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ profile: profA }),
    });
    expect(put1.status).toBe(200);

    // Second PUT profile from phone with dailyNewLimit, newLearned, and extraNewByDate
    const profB = {
      ...createEmptyProfile(),
      updatedAt: '2026-11-28T12:00:00.000Z',
      blitzBestScore: 210,
      dailyNewLimit: 12,
      extraNewByDate: { '2026-11-28': 4 },
      notes: {
        node1: { text: 'Новая заметка', updatedAt: '2026-11-28T12:00:00.000Z' },
        node2: { text: 'Слон на e7!', updatedAt: '2026-11-28T12:00:00.000Z' },
      },
      extraNewUnlockedDate: '2026-11-28',
      extraNewUnlockedCount: 4,
      planQuizHistory: {
        'qgd-exchange-main': {
          lastAnsweredAt: '2026-11-28T11:45:00.000Z',
          nextDueAt: '2026-12-01T11:45:00.000Z',
          streak: 1,
        },
      },
      enabledOpeningIds: ['queens-gambit', 'sicilian'],
      dailyStats: {
        '2026-11-28': {
          reviews: 12,
          correct: 10,
          sparringGames: 0,
          blitzRuns: 2,
          newLearned: 6,
        },
      },
    };
    const put2 = await fetch(`${baseUrl}/api/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ profile: profB }),
    });
    expect(put2.status).toBe(200);
    const mergedBody = (await put2.json()) as { profile: typeof profB };
    expect(mergedBody.profile.blitzBestScore).toBe(210);
    expect(mergedBody.profile.dailyNewLimit).toBe(10);
    expect(mergedBody.profile.extraNewByDate?.['2026-11-28']).toBe(4);
    expect(mergedBody.profile.notes.node1?.text).toBe('Новая заметка');
    expect(mergedBody.profile.notes.node2?.text).toBe('Слон на e7!');
    expect(mergedBody.profile.planQuizHistory?.['qgd-exchange-main']?.streak).toBe(1);
    expect(mergedBody.profile.enabledOpeningIds).toEqual([
      'queens-gambit',
      'sicilian',
    ]);
    expect(mergedBody.profile.dailyStats['2026-11-28']).toEqual({
      reviews: 12,
      correct: 10,
      sparringGames: 1,
      blitzRuns: 2,
      newLearned: 6,
    });
  });
});
