export type FsrsStatus = 'new' | 'learning' | 'review' | 'mastered';

export interface SerializedFsrsCard {
  due: string;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  learning_steps: number;
  state: number;
  last_review?: string;
}

export interface NodeProgressRecord {
  nodeId: string;
  card: SerializedFsrsCard;
  attempts: number;
  lapses: number;
  avgLatencyMs: number;
  lastReviewedAt: string | null;
  status: FsrsStatus;
}

export type ProgressMap = Record<string, NodeProgressRecord>;

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

function pickNewerRecord(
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

export function mergeServerProgressMaps(
  incomingMap: ProgressMap,
  existingMap: ProgressMap
): ProgressMap {
  const merged: ProgressMap = {};
  const allIds = new Set([
    ...Object.keys(incomingMap),
    ...Object.keys(existingMap),
  ]);

  for (const id of allIds) {
    const inc = incomingMap[id];
    const ext = existingMap[id];
    if (inc && !ext) merged[id] = inc;
    else if (!inc && ext) merged[id] = ext;
    else if (inc && ext) merged[id] = pickNewerRecord(inc, ext);
  }
  return merged;
}

export function isValidProgressRecord(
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
