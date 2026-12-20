/** Отдельная заметка урока или курса. */
export interface NoteItem {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export const MAX_NOTE_ITEM_CHARS = 6000;

export function createNoteItem(
  text: string,
  now: number = Date.now(),
  id: string = `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
): NoteItem {
  return { id, text: text.slice(0, MAX_NOTE_ITEM_CHARS), createdAt: now, updatedAt: now };
}

export function updateNoteItem(list: NoteItem[], id: string, text: string, now: number = Date.now()): NoteItem[] {
  return list.map((item) =>
    item.id === id
      ? { ...item, text: text.slice(0, MAX_NOTE_ITEM_CHARS), updatedAt: now }
      : item,
  );
}

export function removeNoteItem(list: NoteItem[], id: string): NoteItem[] {
  return list.filter((item) => item.id !== id);
}

export function sanitizeNoteItems(value: unknown): NoteItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((raw): NoteItem[] => {
    if (typeof raw !== 'object' || raw === null) return [];
    const item = raw as Record<string, unknown>;
    if (
      typeof item.id !== 'string' ||
      !item.id ||
      typeof item.text !== 'string' ||
      typeof item.createdAt !== 'number' ||
      typeof item.updatedAt !== 'number' ||
      seen.has(item.id)
    ) {
      return [];
    }
    seen.add(item.id);
    return [
      {
        id: item.id,
        text: item.text.slice(0, MAX_NOTE_ITEM_CHARS),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      },
    ];
  });
}

export function noteItemsText(items: readonly NoteItem[] | undefined): string {
  return (items ?? [])
    .map((item) => item.text.trim())
    .filter(Boolean)
    .join('\n\n');
}

export function combinedNoteText(primary: string, items: readonly NoteItem[] | undefined): string {
  return [primary.trim(), noteItemsText(items)].filter(Boolean).join('\n\n');
}
