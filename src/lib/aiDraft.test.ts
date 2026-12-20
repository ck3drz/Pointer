import { describe, expect, it } from 'vitest';
import { demoBlueprint } from '../data/demo';
import type { StorageLike } from './store';
import {
  clearAiDraft,
  loadAiDraft,
  loadCourseDescription,
  saveAiDraft,
  saveCourseDescription,
} from './aiDraft';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

describe('aiDraft', () => {
  it('сохраняет и восстанавливает описание курса', () => {
    const storage = memoryStorage();
    const description = {
      topic: 'Python',
      audience: 'Новичок',
      goal: 'Писать скрипты',
      duration: '4 недели',
      hoursPerWeek: '2–3 часа',
    };

    saveCourseDescription(description, storage);

    expect(loadCourseDescription(storage)).toEqual(description);
  });

  it('игнорирует повреждённое описание курса', () => {
    expect(loadCourseDescription(memoryStorage())).toBeNull();
    expect(
      loadCourseDescription(memoryStorage({ 'pointer/ai-description/v1': '{bad' })),
    ).toBeNull();
    expect(
      loadCourseDescription(
        memoryStorage({ 'pointer/ai-description/v1': JSON.stringify({ topic: 42 }) }),
      ),
    ).toBeNull();
  });

  it('сохраняет, загружает и очищает черновик курса', () => {
    const storage = memoryStorage();

    saveAiDraft({ blueprint: demoBlueprint, skeletonReady: false }, storage);
    expect(loadAiDraft(storage)).toEqual({ blueprint: demoBlueprint, skeletonReady: false });

    clearAiDraft(storage);
    expect(loadAiDraft(storage)).toBeNull();
  });

  it('не восстанавливает повреждённый или невалидный черновик', () => {
    expect(
      loadAiDraft(memoryStorage({ 'pointer/ai-draft/v1': '{bad' })),
    ).toBeNull();
    expect(
      loadAiDraft(
        memoryStorage({
          'pointer/ai-draft/v1': JSON.stringify({
            blueprint: { schema: 'course-blueprint/v1', title: 'Без модулей', modules: [] },
          }),
        }),
      ),
    ).toBeNull();
  });

  it('переживает недоступное хранилище', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };

    expect(() => saveCourseDescription({ topic: 'Python' }, broken)).not.toThrow();
    expect(() => saveAiDraft({ blueprint: demoBlueprint, skeletonReady: true }, broken)).not.toThrow();
    expect(() => clearAiDraft(broken)).not.toThrow();
    expect(loadCourseDescription(broken)).toBeNull();
    expect(loadAiDraft(broken)).toBeNull();
  });
});
