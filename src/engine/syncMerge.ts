import type { NodeProgressRecord, ProgressMap } from '../types/opening.js';

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

export function pickNewerProgressRecord(
  localRec: NodeProgressRecord,
  remoteRec: NodeProgressRecord
): NodeProgressRecord {
  const localMs = parseIsoMs(localRec.lastReviewedAt);
  const remoteMs = parseIsoMs(remoteRec.lastReviewedAt);

  if (localMs > remoteMs) return localRec;
  if (remoteMs > localMs) return remoteRec;

  if (localRec.attempts > remoteRec.attempts) return localRec;
  if (remoteRec.attempts > localRec.attempts) return remoteRec;

  return remoteRec;
}

/**
 * Deterministically merges local and remote FSRS progress maps per nodeId.
 * Picks whichever record has the newer lastReviewedAt (tie-break: higher attempts).
 */
export function mergeProgressMaps(
  localMap: ProgressMap,
  remoteMap: ProgressMap
): ProgressMap {
  const merged: ProgressMap = {};
  const allIds = new Set([
    ...Object.keys(localMap),
    ...Object.keys(remoteMap),
  ]);

  for (const id of allIds) {
    const localRec = localMap[id];
    const remoteRec = remoteMap[id];
    if (localRec && !remoteRec) {
      merged[id] = localRec;
    } else if (!localRec && remoteRec) {
      merged[id] = remoteRec;
    } else if (localRec && remoteRec) {
      merged[id] = pickNewerProgressRecord(localRec, remoteRec);
    }
  }

  return merged;
}

export function isValidNodeProgressRecord(
  val: unknown,
  expectedNodeId?: string
): val is NodeProgressRecord {
  if (!val || typeof val !== 'object') return false;
  const rec = val as Record<string, unknown>;
  if (typeof rec.nodeId !== 'string' || rec.nodeId.length === 0) return false;
  if (expectedNodeId !== undefined && rec.nodeId !== expectedNodeId) {
    return false;
  }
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
