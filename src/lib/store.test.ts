import { describe, expect, it } from 'vitest';
import type { StorageLike } from './store';
import { createCourse, emptyProgress, loadState, saveState } from './store';
import { demoBlueprint } from '../data/demo';
import type { AppState } from '../types';

function memoryStorage(initial?: string): StorageLike & { value: string | null } {
  const store = {
    value: initial ?? null,
    getItem: () => store.value,
    setItem: (_key: string, next: string) => {
      store.value = next;
    },
    removeItem: () => {
      store.value = null;
    },
  };
  return store;
}

describe('store', () => {
  it('сохраняет и загружает состояние', () => {
    const storage = memoryStorage();
    const course = createCourse(demoBlueprint, 'import');
    const state: AppState = {
      courses: [course],
      schedule: { [`${course.id}::0.0`]: '2026-12-15' },
      progress: {
        [course.id]: {
          ...emptyProgress(),
          done: { '0.0': true },
          courseNote: 'общая заметка по курсу',
          blocks: [
            { id: 'block-1', title: 'Шпаргалка', content: '## Своя шпаргалка', createdAt: 1 },
          ],
          quiz: {
            '1.3': {
              bestScore: 67,
              lastScore: 67,
              attempts: 1,
              passed: false,
              updatedAt: 2,
            },
          },
        },
      },
    };

    saveState(state, storage);
    const loaded = loadState(storage);

    expect(loaded.courses).toHaveLength(1);
    expect(loaded.courses[0].title).toBe(course.title);
    expect(loaded.progress[course.id].done['0.0']).toBe(true);
    expect(loaded.progress[course.id].courseNote).toBe('общая заметка по курсу');
    expect(loaded.progress[course.id].blocks?.[0].title).toBe('Шпаргалка');
    expect(loaded.progress[course.id].quiz?.['1.3'].bestScore).toBe(67);
    expect(loaded.schedule[`${course.id}::0.0`]).toBe('2026-12-15');
  });

  it('возвращает пустое состояние на битых данных', () => {
    const loaded = loadState(memoryStorage('{не json'));
    expect(loaded.courses).toHaveLength(0);
    expect(loaded.progress).toEqual({});
  });

  it('отбрасывает курсы без уроков', () => {
    const broken = JSON.stringify({
      courses: [{ id: 'x', title: 'Пустой', modules: [] }],
      progress: {},
    });
    expect(loadState(memoryStorage(broken)).courses).toHaveLength(0);
  });
  it('сохраняет тест урока после перезагрузки', () => {
    const storage = memoryStorage();
    const course = createCourse(demoBlueprint, 'import');
    const quizLesson = course.modules.flatMap((m) => m.lessons).find((l) => l.quiz);
    expect(quizLesson?.quiz?.questions.length).toBeGreaterThan(0);
    saveState(
      { courses: [course], schedule: {}, progress: { [course.id]: emptyProgress() } },
      storage,
    );
    const loaded = loadState(storage);
    const reloaded = loaded.courses[0].modules.flatMap((m) => m.lessons).find((l) => l.quiz);
    expect(reloaded?.quiz?.questions.length).toBe(quizLesson?.quiz?.questions.length);
    expect(reloaded?.quiz?.pass_score).toBe(quizLesson?.quiz?.pass_score);
  });

  it('нормализует позиции чтения и отбрасывает некорректные', () => {
    const storage = memoryStorage();
    const course = createCourse(demoBlueprint, 'import');
    const withPositions = {
      ...emptyProgress(),
      readingPositions: { '0.0': 412.6, '0.1': -5, bad: 'text' },
    } as never;
    saveState({ courses: [course], schedule: {}, progress: { [course.id]: withPositions } }, storage);
    expect(loadState(storage).progress[course.id].readingPositions).toEqual({ '0.0': 413 });
  });

  it('сохраняет аннотации и отбрасывает битые', () => {
    const storage = memoryStorage();
    const course = createCourse(demoBlueprint, 'import');
    const good = { id: 'a1', lessonKey: '0.0', blockIndex: 0, selectedText: 'цикл', startOffset: 0, endOffset: 4, type: 'highlight' as const, createdAt: 1, updatedAt: 1 };
    const withBroken = { ...emptyProgress(), annotations: [good, { id: 'x' }] as never };
    saveState({ courses: [course], schedule: {}, progress: { [course.id]: withBroken } }, storage);
    expect(loadState(storage).progress[course.id].annotations).toEqual([good]);
  });
});
