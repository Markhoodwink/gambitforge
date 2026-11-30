import { Chess } from 'chess.js';

export const DEFAULT_START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Ensures any FEN string has 6 space-delimited fields before passing to chess.js.
 * Appends `0 1` to valid 4-field normalized FENs and falls back to DEFAULT_START_FEN
 * on empty, null, or malformed inputs.
 */
export function normalizeToSixFieldFen(fen?: string | null): string {
  if (typeof fen !== 'string') return DEFAULT_START_FEN;
  const trimmed = fen.trim();
  if (!trimmed) return DEFAULT_START_FEN;
  const fields = trimmed.split(/\s+/);
  if (fields.length === 4) {
    return `${trimmed} 0 1`;
  }
  if (fields.length < 4 || fields.length > 6) {
    return DEFAULT_START_FEN;
  }
  return trimmed;
}

/**
 * Safely instantiates a Chess instance from any FEN input without ever throwing.
 */
export function safeCreateChess(fen?: string | null): Chess {
  try {
    return new Chess(normalizeToSixFieldFen(fen));
  } catch {
    return new Chess();
  }
}
