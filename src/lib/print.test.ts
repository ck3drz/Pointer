import { describe, expect, it } from 'vitest';
import type { CourseProgress } from '../types';
import { demoBlueprint } from '../data/demo';
import { coursePrintNotes, hasPrintExtras, lessonPrintNotes } from './print';
import { createCourse } from './store';

const course = createCourse(demoBlueprint, 'import');

function progress(): CourseProgress {
  return {
    done: {},
    notes: { '0.0': '  Основная заметка  ', '0.1': '   ' },
    lessonNoteItems: {
      '0.0': [
        { id: 'a', text: ' Дополнительная заметка ', createdAt: 1, updatedAt: 1 },
        { id: 'b', text: '   ', createdAt: 1, updatedAt: 1 },
      ],
    },
    courseNote: ' Заметка к курсу ',
    courseNoteItems: [{ id: 'c', text: 'Ещё заметка', createdAt: 1, updatedAt: 1 }],
    blocks: [{ id: 'block', title: 'Шпаргалка', content: 'Текст', createdAt: 1 }],
  };
}

describe('print helpers', () => {
  it('собирает и очищает заметки урока', () => {
    const value = progress();
    expect(lessonPrintNotes(value, '0.0')).toEqual(['Основная заметка', 'Дополнительная заметка']);
    expect(lessonPrintNotes(value, '0.1')).toEqual([]);
    expect(lessonPrintNotes(undefined, '0.0')).toEqual([]);
  });

  it('собирает заметки курса', () => {
    expect(coursePrintNotes(progress())).toEqual(['Заметка к курсу', 'Ещё заметка']);
    expect(coursePrintNotes(undefined)).toEqual([]);
  });

  it('понимает, есть ли что добавлять в печать', () => {
    expect(hasPrintExtras(course, undefined)).toBe(false);
    expect(hasPrintExtras(course, progress())).toBe(true);
    expect(
      hasPrintExtras(course, {
        done: {},
        notes: {},
        courseNote: '',
        blocks: [],
      }),
    ).toBe(false);
  });

  it('учитывает только заметки к урокам без заметок курса и блоков', () => {
    expect(
      hasPrintExtras(course, {
        done: {},
        notes: { '0.0': 'Заметка' },
      }),
    ).toBe(true);
  });
});
