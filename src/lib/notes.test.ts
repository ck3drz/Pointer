import { describe, expect, it } from 'vitest';
import {
  combinedNoteText,
  createNoteItem,
  noteItemsText,
  removeNoteItem,
  sanitizeNoteItems,
  updateNoteItem,
} from './notes';

describe('notes', () => {
  it('создаёт, изменяет и удаляет отдельную заметку', () => {
    const first = createNoteItem('Первая', 1000, 'n1');
    const second = createNoteItem('Вторая', 2000, 'n2');
    const updated = updateNoteItem([first, second], 'n1', 'Первая правка', 3000);
    expect(updated[0]).toMatchObject({ id: 'n1', text: 'Первая правка', updatedAt: 3000 });
    expect(removeNoteItem(updated, 'n2')).toEqual([updated[0]]);
  });

  it('отбрасывает повреждённые и дублирующиеся заметки', () => {
    const good = createNoteItem('Текст', 1000, 'n1');
    expect(
      sanitizeNoteItems([good, good, null, { id: 'x' }, { ...good, id: 'n2', text: 42 }]),
    ).toEqual([good]);
    expect(sanitizeNoteItems('нет')).toEqual([]);
  });

  it('склеивает основную и дополнительные заметки для контекста AI', () => {
    const items = [createNoteItem('  Дополнительная  ', 1000, 'n1')];
    expect(noteItemsText(items)).toBe('Дополнительная');
    expect(combinedNoteText('Основная', items)).toBe('Основная\n\nДополнительная');
    expect(combinedNoteText('', items)).toBe('Дополнительная');
  });
});
