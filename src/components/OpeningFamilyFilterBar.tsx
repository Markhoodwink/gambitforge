import {
  getDecksInFamily,
  OPENING_FAMILIES,
} from '../data/openingsRegistry';
import type { OpeningFilterValue } from '../types/opening';

export interface OpeningFamilyFilterBarProps {
  value: OpeningFilterValue;
  onChange: (next: OpeningFilterValue) => void;
  compact?: boolean;
}

export function OpeningFamilyFilterBar({
  value,
  onChange,
  compact = false,
}: OpeningFamilyFilterBarProps) {
  if (
    OPENING_FAMILIES.length <= 1 &&
    getDecksInFamily(OPENING_FAMILIES[0]?.id ?? '').length <= 1
  ) {
    return null;
  }

  const activeFamilyId =
    value.kind === 'family'
      ? value.familyId
      : value.kind === 'opening'
        ? OPENING_FAMILIES.find((f) => f.deckIds.includes(value.openingId))?.id
        : undefined;

  const activeFamilyDecks = activeFamilyId
    ? getDecksInFamily(activeFamilyId)
    : [];

  const row1BtnBase = compact
    ? 'shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium transition'
    : 'shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition';

  const row2BtnBase = compact
    ? 'shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium transition'
    : 'shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
        <button
          type="button"
          onClick={() => onChange({ kind: 'all' })}
          className={`${row1BtnBase} ${
            value.kind === 'all'
              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Все дебюты
        </button>
        {OPENING_FAMILIES.map((family) => {
          const isSelected = activeFamilyId === family.id;
          const isMulti = family.deckIds.length > 1;
          return (
            <button
              key={family.id}
              type="button"
              onClick={() => {
                if (isMulti) {
                  onChange({ kind: 'family', familyId: family.id });
                } else {
                  onChange({ kind: 'opening', openingId: family.deckIds[0] });
                }
              }}
              className={`inline-flex items-center gap-1.5 ${row1BtnBase} ${
                isSelected
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>
                {family.playerColor === 'white' ? '♔' : '♚'} {family.shortTitle}
              </span>
              {isMulti && (
                <span className="rounded bg-[var(--bg-surface-2)] px-1 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                  {family.deckIds.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeFamilyDecks.length > 1 && activeFamilyId && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
          <button
            type="button"
            onClick={() => onChange({ kind: 'family', familyId: activeFamilyId })}
            className={`${row2BtnBase} ${
              value.kind === 'family'
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Все системы
          </button>
          {activeFamilyDecks.map((deck) => {
            const isSystemActive =
              value.kind === 'opening' && value.openingId === deck.id;
            return (
              <button
                key={deck.id}
                type="button"
                onClick={() => onChange({ kind: 'opening', openingId: deck.id })}
                className={`${row2BtnBase} ${
                  isSystemActive
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-deep)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {deck.shortTitle}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
