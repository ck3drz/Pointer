import { describe, expect, it } from 'vitest';
import { demoBlueprint } from '../data/demo';
import { applyLessonPatchToBlueprint } from './aiGeneration';
import { courseToJson, courseToMarkdown } from './export';
import { parseLessonMaterial } from './lessonMaterial';
import { normalizeCourse } from './store';
import { validateBlueprint } from './validate';
import type { Course } from '../types';

function blueprintWithSkills(skills: unknown) {
  return {
    schema: 'course-blueprint/v1',
    title: 'Курс',
    modules: [
      {
        title: 'Модуль',
        lessons: [
          {
            title: 'Урок',
            type: 'reading',
            estimated_minutes: 20,
            skills,
          },
        ],
      },
    ],
  };
}

describe('навыки урока', () => {
  it('валидирует, обрезает и дедуплицирует навыки', () => {
    const result = validateBlueprint(blueprintWithSkills(['  Уметь X  ', 'Уметь X', 'Понимать Y']));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.course.modules[0].lessons[0].skills).toEqual(['Уметь X', 'Понимать Y']);
  });

  it('отклоняет не-массив навыков с путём до поля', () => {
    const result = validateBlueprint(blueprintWithSkills('Уметь X'));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0].path).toBe('modules[0].lessons[0].skills');
  });

  it('сохраняет навыки при нормализации и экспорте', () => {
    const course: Course = {
      ...demoBlueprint,
      id: 'course-skills',
      createdAt: 1,
      source: 'import',
      modules: demoBlueprint.modules.map((module, moduleIndex) => ({
        ...module,
        lessons: module.lessons.map((lesson, lessonIndex) =>
          moduleIndex === 0 && lessonIndex === 0
            ? { ...lesson, skills: ['  Уметь читать код  '] }
            : lesson,
        ),
      })),
    };

    const normalized = normalizeCourse(course);
    expect(normalized?.modules[0].lessons[0].skills).toEqual(['Уметь читать код']);
    expect(JSON.parse(courseToJson(normalized!)).modules[0].lessons[0].skills).toEqual([
      'Уметь читать код',
    ]);
    expect(courseToMarkdown(normalized!)).toContain('**Навыки:** Уметь читать код');
  });

  it('обновляет навыки при применении материала урока', () => {
    const next = applyLessonPatchToBlueprint(demoBlueprint, 0, 0, {
      content: 'Текст',
      skills: ['Новый навык'],
    });
    expect(next.modules[0].lessons[0].skills).toEqual(['Новый навык']);
  });

  it('читает навыки из JSON урока', () => {
    const result = parseLessonMaterial(
      JSON.stringify({
        title: 'Урок',
        type: 'reading',
        estimated_minutes: 20,
        content: 'Достаточно длинный текст урока.',
        skills: ['Уметь делать X'],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.skills).toEqual(['Уметь делать X']);
  });
});
