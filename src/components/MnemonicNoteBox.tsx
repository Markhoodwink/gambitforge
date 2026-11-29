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
        className="mt-2.5 rounded-lg border border-[#d4a253]/35 bg-[#161411] p-3"
      >
        <label
          htmlFor={`note-${nodeId}`}
          className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#d4a253]"
        >
          <span>Моя заметка / ассоциация</span>
          <span className="font-mono text-[10px] text-[#a89e8e]">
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
          className="w-full rounded-md border border-[#ece0cc]/15 bg-[#1c1a17] px-2.5 py-1.5 text-xs text-[#f2ece1] placeholder-[#a89e8e]/60 focus:border-[#d4a253]/60 focus:outline-none"
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-md bg-[#d4a253] px-2.5 py-1 text-[11px] font-semibold text-[#131210] transition hover:bg-[#e0b268]"
          >
            <Check className="h-3 w-3" />
            Сохранить
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-md px-2.5 py-1 text-[11px] text-[#a89e8e] transition hover:text-[#f2ece1]"
          >
            Отмена
          </button>
        </div>
      </form>
    );
  }

  if (hasNote) {
    return (
      <div className="mt-2.5 flex items-start justify-between gap-2 rounded-lg border border-[#d4a253]/25 bg-[#d4a253]/10 px-2.5 py-1.5">
        <div className="flex min-w-0 items-start gap-2">
          <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d4a253]" />
          <p className="text-xs leading-relaxed text-[#f2ece1]">{initialText}</p>
        </div>
        <button
          type="button"
          onClick={handleOpenEdit}
          title="Редактировать заметку"
          className="shrink-0 rounded p-1 text-[#d4a253]/80 transition hover:bg-[#d4a253]/15 hover:text-[#f2ece1]"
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
      className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#ece0cc]/15 px-2.5 py-1 text-[11px] font-medium text-[#a89e8e] transition hover:border-[#d4a253]/40 hover:text-[#d4a253]"
    >
      <Plus className="h-3 w-3" />
      + Заметка
    </button>
  );
}
