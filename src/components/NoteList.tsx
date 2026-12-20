import { useEffect, useRef } from 'react';
import {
  MAX_NOTE_ITEM_CHARS,
  createNoteItem,
  removeNoteItem,
  updateNoteItem,
  type NoteItem,
} from '../lib/notes';
import { PlusIcon, TrashIcon } from './Icons';

interface NoteListProps {
  items: NoteItem[];
  onChange: (next: NoteItem[]) => void;
  label: string;
  addLabel: string;
  placeholder: string;
}

/** Список дополнительных заметок: каждая заметка редактируется и удаляется отдельно. */
export function NoteList({ items, onChange, label, addLabel, placeholder }: NoteListProps) {
  const focusIdRef = useRef<string | null>(null);
  const inputRefs = useRef(new Map<string, HTMLTextAreaElement>());

  useEffect(() => {
    const id = focusIdRef.current;
    if (!id) return;
    focusIdRef.current = null;
    const field = inputRefs.current.get(id);
    field?.focus();
    field?.scrollIntoView?.({ block: 'nearest' });
  }, [items]);

  function add() {
    const item = createNoteItem('');
    focusIdRef.current = item.id;
    onChange([...items, item]);
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-muted">{label}</p>
        <span className="text-[11px] text-muted">{items.length > 0 ? `${items.length} шт.` : 'пока нет'}</span>
      </div>
      {items.length > 0 && (
        <div className="mt-2 space-y-2">
          {items.map((item, index) => (
            <div key={item.id} className="rounded-xl border border-line bg-surface p-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`note-item-${item.id}`}
                  className="text-[11px] text-muted"
                >
                  {label} · {index + 1}
                </label>
                <button
                  type="button"
                  onClick={() => onChange(removeNoteItem(items, item.id))}
                  aria-label={`Удалить заметку ${index + 1}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </button>
              </div>
              <textarea
                id={`note-item-${item.id}`}
                ref={(node) => {
                  if (node) inputRefs.current.set(item.id, node);
                  else inputRefs.current.delete(item.id);
                }}
                value={item.text}
                onChange={(event) => onChange(updateNoteItem(items, item.id, event.target.value))}
                rows={3}
                maxLength={MAX_NOTE_ITEM_CHARS}
                placeholder={placeholder}
                className="mt-1 w-full resize-y rounded-lg border border-line bg-paper/60 px-2.5 py-2 text-xs leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={add}
        className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/40 hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <PlusIcon className="h-3.5 w-3.5" />
        {addLabel}
      </button>
    </div>
  );
}
