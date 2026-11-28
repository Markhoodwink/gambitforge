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
        className="mt-3 rounded-lg border border-amber-500/35 bg-slate-950/80 p-3"
      >
        <label
          htmlFor={`note-${nodeId}`}
          className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-amber-300"
        >
          <span>Моя заметка / ассоциация</span>
          <span className="font-mono text-[10px] text-slate-500">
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
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            <Check className="h-3 w-3" />
            Сохранить
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-md px-2.5 py-1 text-[11px] text-slate-400 transition hover:text-slate-200"
          >
            Отмена
          </button>
        </div>
      </form>
    );
  }

  if (hasNote) {
    return (
      <div className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2">
        <div className="flex min-w-0 items-start gap-2">
          <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <p className="text-xs leading-relaxed text-amber-100">{initialText}</p>
        </div>
        <button
          type="button"
          onClick={handleOpenEdit}
          title="Редактировать заметку"
          className="shrink-0 rounded p-1 text-amber-300/70 transition hover:bg-amber-500/15 hover:text-amber-200"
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
      className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-700/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-amber-500/40 hover:text-amber-300"
    >
      <Plus className="h-3 w-3" />
      Моя заметка / ассоциация
    </button>
  );
}
