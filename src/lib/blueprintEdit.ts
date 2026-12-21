import type { CourseBlueprint, CourseModule, Lesson } from '../types';

export interface BlueprintShapeEdit {
  title?: string;
  moduleCount?: number;
  lessonsPerModule?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function placeholderLesson(index: number): Lesson {
  return {
    title: `Урок ${index + 1}`,
    type: 'reading',
    estimated_minutes: 30,
    content: '',
    resources: [],
  };
}

function resizeLessons(module: CourseModule, target: number): CourseModule {
  const lessons = module.lessons.slice(0, target);
  while (lessons.length < target) lessons.push(placeholderLesson(lessons.length));
  return { ...module, lessons };
}

/**
 * Меняет название и форму каркаса до импорта. Тексты уже готовых уроков сохраняются,
 * если урок не попал под сокращение; новые уроки создаются как заготовки.
 */
export function reshapeBlueprint(blueprint: CourseBlueprint, edit: BlueprintShapeEdit): CourseBlueprint {
  const title = edit.title !== undefined ? edit.title : blueprint.title;
  let modules = blueprint.modules.map((module) => ({
    ...module,
    lessons: module.lessons.map((lesson) => ({ ...lesson })),
  }));

  if (edit.moduleCount !== undefined && Number.isFinite(edit.moduleCount)) {
    const target = clamp(edit.moduleCount, 1, 12);
    if (modules.length > target) modules = modules.slice(0, target);
    while (modules.length < target) {
      const count = edit.lessonsPerModule ?? 1;
      modules.push({
        title: `Модуль ${modules.length + 1}`,
        lessons: Array.from({ length: clamp(count, 1, 20) }, (_, index) => placeholderLesson(index)),
      });
    }
  }

  if (edit.lessonsPerModule !== undefined && Number.isFinite(edit.lessonsPerModule)) {
    const target = clamp(edit.lessonsPerModule, 1, 20);
    modules = modules.map((module) => resizeLessons(module, target));
  }

  return { ...blueprint, title, modules };
}
