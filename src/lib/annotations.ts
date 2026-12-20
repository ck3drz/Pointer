/** Аннотация к фрагменту урока. Привязка — блок урока + диапазон символов внутри блока. */
export interface TextAnnotation {
  id: string;
  /** Ключ урока вида "<moduleIndex>.<lessonIndex>". */
  lessonKey: string;
  /** Порядковый номер смыслового блока урока (верхний уровень отрисованного текста). */
  blockIndex: number;
  selectedText: string;
  startOffset: number;
  endOffset: number;
  type: 'highlight' | 'note';
  noteText?: string;
  createdAt: number;
  updatedAt: number;
}

export type AnchorStatus =
  | { status: 'ok'; startOffset: number; endOffset: number }
  | { status: 'rebind' };

/** Текст выделения короче этого не сохраняем: это случайный клик. */
export const MIN_SELECTION_CHARS = 2;
export const MAX_SELECTION_CHARS = 500;
export const MAX_NOTE_CHARS = 2000;

export function createAnnotation(
  input: Pick<TextAnnotation, 'lessonKey' | 'blockIndex' | 'selectedText' | 'startOffset' | 'endOffset' | 'type' | 'noteText'>,
  now: number = Date.now(),
  id: string = `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
): TextAnnotation {
  return { ...input, id, createdAt: now, updatedAt: now };
}

export function updateNote(annotation: TextAnnotation, noteText: string, now: number = Date.now()): TextAnnotation {
  return {
    ...annotation,
    type: 'note',
    noteText: noteText.trim().slice(0, MAX_NOTE_CHARS),
    updatedAt: now,
  };
}

export function removeAnnotation(list: TextAnnotation[], id: string): TextAnnotation[] {
  return list.filter((item) => item.id !== id);
}

/** Аннотации одного урока: остальные уроки не трогаем. */
export function annotationsForLesson(list: TextAnnotation[] | undefined, lessonKey: string): TextAnnotation[] {
  return (list ?? []).filter((item) => item.lessonKey === lessonKey);
}

/** Диапазон внутри одного блока урока. */
export interface TextRange {
  blockIndex: number;
  startOffset: number;
  endOffset: number;
}

/** Выделения хайлайтером (type: 'highlight'), пересекающиеся с диапазоном в том же блоке. */
export function overlappingHighlights(
  list: readonly TextAnnotation[] | undefined,
  lessonKey: string,
  range: TextRange,
): TextAnnotation[] {
  return (list ?? []).filter(
    (item) =>
      item.lessonKey === lessonKey &&
      item.type === 'highlight' &&
      item.blockIndex === range.blockIndex &&
      item.startOffset < range.endOffset &&
      range.startOffset < item.endOffset,
  );
}

/**
 * Проверяет, на месте ли фрагмент после изменения урока.
 * Совпало в исходном месте — ок. Иначе ищем текст и принимаем только однозначное совпадение.
 * Если текст пропал или встречается несколько раз, аннотация не удаляется, а просит привязать заново.
 */
export function resolveAnnotation(annotation: TextAnnotation, blockText: string): AnchorStatus {
  const { selectedText, startOffset, endOffset } = annotation;
  if (blockText.slice(startOffset, endOffset) === selectedText) {
    return { status: 'ok', startOffset, endOffset };
  }
  const first = blockText.indexOf(selectedText);
  if (first === -1) return { status: 'rebind' };
  if (blockText.indexOf(selectedText, first + 1) !== -1) return { status: 'rebind' };
  return { status: 'ok', startOffset: first, endOffset: first + selectedText.length };
}

/** Нормализация из хранилища: мусор и неполные записи отбрасываем, не ломая остальные. */
export function sanitizeAnnotations(value: unknown): TextAnnotation[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): TextAnnotation[] => {
    if (typeof item !== 'object' || item === null) return [];
    const a = item as Record<string, unknown>;
    const ok =
      typeof a.id === 'string' &&
      typeof a.lessonKey === 'string' &&
      typeof a.blockIndex === 'number' &&
      typeof a.selectedText === 'string' &&
      typeof a.startOffset === 'number' &&
      typeof a.endOffset === 'number' &&
      a.endOffset > a.startOffset &&
      (a.type === 'highlight' || a.type === 'note') &&
      typeof a.createdAt === 'number' &&
      typeof a.updatedAt === 'number';
    if (!ok) return [];
    return [
      {
        id: a.id as string,
        lessonKey: a.lessonKey as string,
        blockIndex: a.blockIndex as number,
        selectedText: (a.selectedText as string).slice(0, MAX_SELECTION_CHARS),
        startOffset: a.startOffset as number,
        endOffset: a.endOffset as number,
        type: a.type as 'highlight' | 'note',
        noteText: typeof a.noteText === 'string' ? a.noteText.slice(0, MAX_NOTE_CHARS) : undefined,
        createdAt: a.createdAt as number,
        updatedAt: a.updatedAt as number,
      },
    ];
  });
}
