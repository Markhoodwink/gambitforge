import type { NodeProgressRecord, ProgressMap } from '../types/opening';

export interface ProgressBackupPayload {
  version: 2;
  app: 'gambitforge';
  exportedAt: string;
  progress: ProgressMap;
}

export function exportProgressJson(progress: ProgressMap): string {
  const payload: ProgressBackupPayload = {
    version: 2,
    app: 'gambitforge',
    exportedAt: new Date().toISOString(),
    progress,
  };
  return JSON.stringify(payload, null, 2);
}

function isValidRecord(val: unknown): val is NodeProgressRecord {
  if (!val || typeof val !== 'object') return false;
  const rec = val as Record<string, unknown>;
  if (typeof rec.nodeId !== 'string' || rec.nodeId.length === 0) return false;
  if (typeof rec.attempts !== 'number' || typeof rec.lapses !== 'number') {
    return false;
  }
  if (
    rec.status !== 'new' &&
    rec.status !== 'learning' &&
    rec.status !== 'review' &&
    rec.status !== 'mastered'
  ) {
    return false;
  }

  const card = rec.card as Record<string, unknown> | undefined;
  if (!card || typeof card !== 'object') return false;
  if (
    typeof card.due !== 'string' ||
    typeof card.stability !== 'number' ||
    typeof card.difficulty !== 'number' ||
    typeof card.state !== 'number'
  ) {
    return false;
  }
  return true;
}

export function importProgressJson(
  rawJson: string
):
  | { ok: true; progress: ProgressMap; count: number }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Некорректный JSON-файл.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Файл не содержит объект резервной копии.' };
  }

  const payload = parsed as Record<string, unknown>;
  if (payload.app !== 'gambitforge' || payload.version !== 2) {
    return {
      ok: false,
      error: 'Неподдерживаемый формат файла резервной копии GambitForge.',
    };
  }

  if (!payload.progress || typeof payload.progress !== 'object') {
    return { ok: false, error: 'В файле отсутствует раздел прогресса.' };
  }

  const nextProgress: ProgressMap = {};
  const entries = Object.entries(payload.progress as Record<string, unknown>);
  for (const [key, val] of entries) {
    if (!isValidRecord(val) || val.nodeId !== key) {
      return {
        ok: false,
        error: `Повреждённая запись карточки (${key}). Импорт отменён.`,
      };
    }
    nextProgress[key] = val;
  }

  return {
    ok: true,
    progress: nextProgress,
    count: entries.length,
  };
}
