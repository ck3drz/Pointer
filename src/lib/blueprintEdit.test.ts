import { describe, expect, it } from 'vitest';
import { demoBlueprint } from '../data/demo';
import { reshapeBlueprint } from './blueprintEdit';

describe('reshapeBlueprint', () => {
  it('меняет только название, не трогая структуру', () => {
    const next = reshapeBlueprint(demoBlueprint, { title: '  Новый курс  ' });
    expect(next.title).toBe('  Новый курс  ');
    expect(next.modules.map((module) => module.lessons.length)).toEqual(
      demoBlueprint.modules.map((module) => module.lessons.length),
    );
    expect(next.modules[0].lessons[0].content).toBe(demoBlueprint.modules[0].lessons[0].content);
  });

  it('добавляет и убирает модули и уроки, сохраняя готовый текст', () => {
    const targetModules = demoBlueprint.modules.length + 1;
    const expanded = reshapeBlueprint(demoBlueprint, {
      moduleCount: targetModules,
      lessonsPerModule: 2,
    });
    expect(expanded.modules).toHaveLength(targetModules);
    expect(expanded.modules.every((module) => module.lessons.length === 2)).toBe(true);
    expect(expanded.modules[0].lessons[0].content).toBe(demoBlueprint.modules[0].lessons[0].content);
    expect(expanded.modules[targetModules - 1].title).toBe(`Модуль ${targetModules}`);

    const shrunk = reshapeBlueprint(expanded, { moduleCount: 1 });
    expect(shrunk.modules).toHaveLength(1);
    expect(shrunk.modules[0].lessons).toHaveLength(2);
  });
});
