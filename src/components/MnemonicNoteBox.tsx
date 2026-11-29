import { useState } from 'react';
import { Check, Pencil, Pin, Plus } from 'lucide-react';

export interface MnemonicNoteBoxProps {
  nodeId: string;
  initialText: string;
  onSave: (nodeId: string, text: string) => void;
}

export function MnemonicNoteBox({
  nodeId,
  initialText,
  onSave,
}: MnemonicNoteBoxProps) {
  const [editing, setEditing] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>(initialText);

  const hasNote = initialText.trim().length > 0;

  const handleOpenEdit = () => {
    setDraft(initialText);
    setEditing(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(nodeId, draft);
    setEditing(false);
  };

  if (editing) {
    return (
      <form
        onSubmit={handleSave}
        className="mt-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--bg-deep)] p-3"
      >
        <label
          htmlFor={`note-${nodeId}`}
          className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[var(--accent)]"
        >
          <span>Моя заметка / ассоциация</span>
          <span className="font-mono text-[10px] text-[var(--text-muted)]">
            {draft.length}/240
          </span>
        </label>
        <input
          id={`note-${nodeId}`}
          type="text"
          maxLength={240}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Например: Если слон на e7 — не прыгать Bg5, его съедят!"
          className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]/60 focus:border-[var(--accent)] focus:outline-none"
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
          >
            <Check className="h-3 w-3" />
            Сохранить
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-md px-2.5 py-1 text-[11px] text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
          >
            Отмена
          </button>
        </div>
      </form>
    );
  }

  if (hasNote) {
    return (
      <div className="mt-2.5 flex items-start justify-between gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1.5">
        <div className="flex min-w-0 items-start gap-2">
          <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          <p className="text-xs leading-relaxed text-[var(--text-primary)]">
            {initialText}
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenEdit}
          title="Редактировать заметку"
          className="shrink-0 rounded p-1 text-[var(--accent)] transition hover:bg-[var(--accent-soft)]"
        >
          <Pencil className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpenEdit}
      className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
    >
      <Plus className="h-3 w-3" />
      Заметка
    </button>
  );
}
