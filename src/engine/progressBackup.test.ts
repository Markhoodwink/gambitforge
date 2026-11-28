import { describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { exportProgressJson, importProgressJson } from './progressBackup';
import { gradeNodeWithFsrs } from './progressStore';

describe('progressBackup JSON export & import', () => {
  it('round-trips valid FSRS progress cleanly', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const graded = gradeNodeWithFsrs({}, 'test-node-fen', Rating.Good, 4500, now);
    const json = exportProgressJson(graded.nextProgress);

    const imported = importProgressJson(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.count).toBe(1);
      expect(imported.progress['test-node-fen']?.attempts).toBe(1);
      expect(imported.progress['test-node-fen']?.avgLatencyMs).toBe(4500);
    }
  });

  it('rejects malformed JSON and invalid backup schemas', () => {
    expect(importProgressJson('{not-json').ok).toBe(false);
    expect(
      importProgressJson(JSON.stringify({ app: 'other', version: 2, progress: {} })).ok
    ).toBe(false);
    expect(
      importProgressJson(
        JSON.stringify({
          app: 'gambitforge',
          version: 2,
          progress: { badKey: { nodeId: 'mismatch' } },
        })
      ).ok
    ).toBe(false);
  });
});
