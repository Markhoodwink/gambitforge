import { Rating, type Grade } from 'ts-fsrs';

export interface AutoRatingInput {
  hadMistake: boolean;
  usedHint: boolean;
  latencyMs: number;
}

/**
 * Maps recall accuracy and response latency to ts-fsrs Grade:
 * - Mistake or hint -> Again
 * - > 12s -> Hard
 * - 4s..12s -> Good
 * - < 4s -> Easy
 */
export function computeAutoRating({
  hadMistake,
  usedHint,
  latencyMs,
}: AutoRatingInput): Grade {
  if (hadMistake || usedHint) return Rating.Again;
  if (latencyMs > 12000) return Rating.Hard;
  if (latencyMs >= 4000) return Rating.Good;
  return Rating.Easy;
}

function pluralizeDays(days: number): string {
  const mod10 = days % 10;
  const mod100 = days % 100;
  if (mod10 === 1 && mod100 !== 11) return `${days} дн.`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${days} дн.`;
  }
  return `${days} дн.`;
}

export function formatIntervalRussian(
  dueIso: string,
  now: Date = new Date()
): string {
  const dueDate = new Date(dueIso);
  const diffMs = Math.max(0, dueDate.getTime() - now.getTime());
  const diffMinutes = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMs / 3600000);
  const diffDays = Math.round(diffMs / 86400000);

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isLocalTomorrow =
    dueDate.getFullYear() === tomorrow.getFullYear() &&
    dueDate.getMonth() === tomorrow.getMonth() &&
    dueDate.getDate() === tomorrow.getDate();

  if (diffMinutes < 60) {
    return `Повтор через ${Math.max(1, diffMinutes)} мин.`;
  }
  if ((isLocalTomorrow && diffMs >= 12 * 3600000) || diffDays === 1) {
    return 'Повтор завтра';
  }
  if (diffHours < 24) {
    return `Повтор через ${diffHours} ч.`;
  }
  return `Повтор через ${pluralizeDays(Math.max(2, diffDays))}`;
}

export function formatLatencySeconds(latencyMs: number): string {
  return `${(Math.max(0, latencyMs) / 1000).toFixed(1)}с`;
}

export function formatRatingBadgeRussian(
  rating: Grade,
  latencyMs: number,
  dueIso: string,
  now: Date = new Date()
): string {
  const sec = formatLatencySeconds(latencyMs);
  const interval = formatIntervalRussian(dueIso, now);

  if (rating === Rating.Easy) {
    return `Уверенно (${sec}) · ${interval}`;
  }
  if (rating === Rating.Good) {
    return `Хорошо (${sec}) · ${interval}`;
  }
  if (rating === Rating.Hard) {
    return `Долго думали (${sec}) · Сложно · ${interval}`;
  }
  return `Ошибка / подсказка · В буфер Zero-Echo`;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtor();
  }
  return sharedAudioCtx;
}

export function playMoveSound(
  kind: 'move' | 'capture' | 'error' | 'success',
  muted: boolean
): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'move') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.05);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (kind === 'capture') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.065);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (kind === 'error') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.linearRampToValueAtTime(125, now + 0.14);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.06);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    }
  } catch {
    // Ignore audio errors in restricted browsers
  }
}
