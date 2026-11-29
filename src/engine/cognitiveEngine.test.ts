import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import {
  computeAutoRating,
  formatIntervalRussian,
  formatRatingBadgeRussian,
} from './cognitiveEngine';
import { enforceNextDayFloor, gradeNodeWithFsrs } from './progressStore';
import type { ProgressMap } from '../types/opening';

describe('cognitiveEngine latency-aware FSRS grading', () => {
  it('maps latency and errors to exact ts-fsrs Ratings', () => {
    expect(
      computeAutoRating({ hadMistake: true, usedHint: false, latencyMs: 1500 })
    ).toBe(Rating.Again);
    expect(
      computeAutoRating({ hadMistake: false, usedHint: true, latencyMs: 1500 })
    ).toBe(Rating.Again);
    expect(
      computeAutoRating({ hadMistake: false, usedHint: false, latencyMs: 14200 })
    ).toBe(Rating.Hard);
    expect(
      computeAutoRating({ hadMistake: false, usedHint: false, latencyMs: 6500 })
    ).toBe(Rating.Good);
    expect(
      computeAutoRating({ hadMistake: false, usedHint: false, latencyMs: 2800 })
    ).toBe(Rating.Easy);
  });

  it('advances dueAt and updates stability & attempts in ts-fsrs', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const initial: ProgressMap = {};

    const easyRes = gradeNodeWithFsrs(initial, 'node-1', Rating.Easy, 2400, now);
    expect(easyRes.record.attempts).toBe(1);
    expect(easyRes.record.lapses).toBe(0);
    expect(easyRes.record.avgLatencyMs).toBe(2400);
    expect(easyRes.record.card.stability).toBeGreaterThan(0);
    expect(new Date(easyRes.dueIso).getTime()).toBeGreaterThan(now.getTime());

    const againRes = gradeNodeWithFsrs(
      easyRes.nextProgress,
      'node-1',
      Rating.Again,
      8000,
      now
    );
    expect(againRes.record.attempts).toBe(2);
    expect(againRes.record.lapses).toBe(1);
    expect(againRes.record.avgLatencyMs).toBe(5200);
  });

  it('formats Russian intervals and rating badges cleanly', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const fourDaysLater = new Date(now.getTime() + 4 * 86400000).toISOString();
    expect(formatIntervalRussian(fourDaysLater, now)).toBe('Повтор через 4 дн.');
    expect(formatRatingBadgeRussian(Rating.Easy, 2800, fourDaysLater, now)).toBe(
      'Уверенно (2.8с) · Повтор через 4 дн.'
    );
  });

  it('never schedules sub-day 9-minute intervals on Hard/Good/Easy graduations', () => {
    const now = new Date('2026-11-29T10:00:00.000Z');
    const minHoursMs = now.getTime() + 16 * 3600000;
    const tomorrowFloor = enforceNextDayFloor(now, now).getTime();

    for (const rating of [Rating.Hard, Rating.Good, Rating.Easy] as const) {
      const fresh = gradeNodeWithFsrs({}, `node-${rating}`, rating, 5000, now);
      const freshDueMs = new Date(fresh.dueIso).getTime();
      expect(freshDueMs).toBeGreaterThanOrEqual(minHoursMs);
      expect(freshDueMs).toBeGreaterThanOrEqual(tomorrowFloor);
      expect(formatIntervalRussian(fresh.dueIso, now)).not.toContain('мин.');

      // Also verify graduating out of Zero-Echo after an Again lapse
      const lapsed = gradeNodeWithFsrs(
        fresh.nextProgress,
        `node-${rating}`,
        Rating.Again,
        9000,
        now
      );
      expect(new Date(lapsed.dueIso).getTime()).toBe(now.getTime());

      const graduated = gradeNodeWithFsrs(
        lapsed.nextProgress,
        `node-${rating}`,
        rating,
        3500,
        now
      );
      expect(new Date(graduated.dueIso).getTime()).toBeGreaterThanOrEqual(
        minHoursMs
      );
      expect(formatIntervalRussian(graduated.dueIso, now)).not.toContain(
        'мин.'
      );
    }
  });
});
