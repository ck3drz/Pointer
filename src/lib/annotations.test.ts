import { describe, expect, it } from 'vitest';
import {
  annotationsForLesson,
  createAnnotation,
  overlappingHighlights,
  removeAnnotation,
  resolveAnnotation,
  sanitizeAnnotations,
  updateNote,
  type TextAnnotation,
} from './annotations';

const base = createAnnotation(
  { lessonKey: '0.1', blockIndex: 2, selectedText: 'for', startOffset: 4, endOffset: 7, type: 'highlight' },
  1000,
  'a1',
);

describe('аннотации урока', () => {
  it('создаёт выделение с привязкой к блоку и диапазону', () => {
    expect(base).toMatchObject({ id: 'a1', blockIndex: 2, startOffset: 4, endOffset: 7, type: 'highlight' });
  });

  it('заметка превращает выделение в заметку и обрезает текст', () => {
    const note = updateNote(base, '  ' + 'x'.repeat(3000) + '  ', 2000);
    expect(note.type).toBe('note');
    expect(note.noteText?.length).toBe(2000);
    expect(note.updatedAt).toBe(2000);
  });

  it('удаляет только выбранную аннотацию', () => {
    const other = { ...base, id: 'a2' };
    expect(removeAnnotation([base, other], 'a1')).toEqual([other]);
  });

  it('фильтрует аннотации по уроку', () => {
    const elsewhere: TextAnnotation = { ...base, id: 'a3', lessonKey: '1.0' };
    expect(annotationsForLesson([base, elsewhere], '0.1')).toEqual([base]);
  });
});

describe('overlappingHighlights', () => {
  it('находит подсвеченный фрагмент, пересекающийся с диапазоном', () => {
    const note: TextAnnotation = { ...base, id: 'n1', type: 'note', noteText: 'заметка' };
    const result = overlappingHighlights([base, note], '0.1', {
      blockIndex: 2,
      startOffset: 5,
      endOffset: 10,
    });
    expect(result.map((item) => item.id)).toEqual(['a1']);
  });

  it('находит выделение, полностью содержащее диапазон', () => {
    const result = overlappingHighlights([base], '0.1', {
      blockIndex: 2,
      startOffset: 5,
      endOffset: 6,
    });
    expect(result.map((item) => item.id)).toEqual(['a1']);
  });

  it('не считает пересечением касание границ, другой блок, урок или тип', () => {
    const range = { blockIndex: 2, startOffset: 4, endOffset: 7 };
    expect(overlappingHighlights([base], '0.1', { ...range, startOffset: 7, endOffset: 9 })).toEqual([]);
    expect(overlappingHighlights([base], '0.1', { ...range, endOffset: 4 })).toEqual([]);
    expect(overlappingHighlights([base], '0.1', { ...range, blockIndex: 3 })).toEqual([]);
    expect(overlappingHighlights([base], '1.0', range)).toEqual([]);
    const note: TextAnnotation = { ...base, id: 'n1', type: 'note', noteText: 'заметка' };
    expect(overlappingHighlights([note], '0.1', range)).toEqual([]);
  });
});

describe('восстановление после изменения урока', () => {
  it('совпадение в исходном месте — ок', () => {
    expect(resolveAnnotation(base, 'abcdfor x')).toEqual({ status: 'ok', startOffset: 4, endOffset: 7 });
  });

  it('текст сдвинулся, но встречается один раз — находим заново', () => {
    expect(resolveAnnotation(base, 'a for b')).toEqual({ status: 'ok', startOffset: 2, endOffset: 5 });
  });

  it('текст пропал — не удаляем, просим привязать заново', () => {
    expect(resolveAnnotation(base, 'совсем другой текст')).toEqual({ status: 'rebind' });
  });

  it('неоднозначное совпадение не привязываем молча', () => {
    // Исходное место не совпало, а слово встречается дважды: выбирать за пользователя нельзя.
    expect(resolveAnnotation(base, 'for and for')).toEqual({ status: 'rebind' });
  });
});

describe('sanitizeAnnotations', () => {
  it('отбрасывает битые записи и оставляет корректные', () => {
    const result = sanitizeAnnotations([base, { id: 'x' }, null, 'мусор', { ...base, endOffset: 1 }]);
    expect(result).toEqual([base]);
  });

  it('не падает на не-массиве', () => {
    expect(sanitizeAnnotations(undefined)).toEqual([]);
    expect(sanitizeAnnotations({})).toEqual([]);
  });
});
