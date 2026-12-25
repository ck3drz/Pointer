import type { AppState, Course, CourseProgress } from '../types';
import { BACKUP_SCHEMA, BACKUP_VERSION } from './backup';
import { TYPE_LABEL } from './lessonTypes';

/** Резервная копия всей локальной библиотеки: курсы, прогресс, заметки и расписание. */
export function libraryToJson(state: AppState, exportedAt = new Date()): string {
  return JSON.stringify(
    {
      schema: BACKUP_SCHEMA,
      version: BACKUP_VERSION,
      exportedAt: exportedAt.toISOString(),
      courses: state.courses,
      progress: state.progress,
      schedule: state.schedule,
    },
    null,
    2,
  );
}

export function courseToJson(course: Course): string {
  const blueprint = {
    schema: course.schema,
    title: course.title,
    ...(course.goal ? { goal: course.goal } : {}),
    ...(course.audience ? { audience: course.audience } : {}),
    ...(course.duration ? { duration: course.duration } : {}),
    modules: course.modules.map((module) => ({
      title: module.title,
      ...(module.description ? { description: module.description } : {}),
      lessons: module.lessons.map((lesson) => ({
        title: lesson.title,
        type: lesson.type,
        estimated_minutes: lesson.estimated_minutes,
        content: lesson.content,
        ...(lesson.skills && lesson.skills.length > 0 ? { skills: lesson.skills } : {}),
        ...(lesson.resources.length > 0 ? { resources: lesson.resources } : {}),
      })),
    })),
  };

  return JSON.stringify(blueprint, null, 2);
}

export function courseToMarkdown(course: Course, progress?: CourseProgress): string {
  const done = progress?.done ?? {};
  const total = course.modules.reduce((sum, module) => sum + module.lessons.length, 0);
  let completed = 0;

  const lines: string[] = [`# ${course.title}`, ''];

  if (course.goal) lines.push(`> ${course.goal}`, '');

  const meta: string[] = [];
  if (course.audience) meta.push(`**Кому:** ${course.audience}`);
  if (course.duration) meta.push(`**Срок:** ${course.duration}`);

  const body: string[] = [];

  course.modules.forEach((module, moduleIndex) => {
    body.push('', `## ${moduleIndex + 1}. ${module.title}`, '');
    if (module.description) body.push(`_${module.description}_`, '');

    module.lessons.forEach((lesson, lessonIndex) => {
      const key = `${moduleIndex}.${lessonIndex}`;
      const isDone = done[key] === true;
      if (isDone) completed += 1;

      body.push(
        `### ${isDone ? '[x]' : '[ ]'} ${moduleIndex + 1}.${lessonIndex + 1} ${lesson.title}`,
        '',
        `_${TYPE_LABEL[lesson.type]} · ${lesson.estimated_minutes} мин_`,
        '',
      );

      if (lesson.skills && lesson.skills.length > 0) {
        body.push(`**Навыки:** ${lesson.skills.join('; ')}`, '');
      }
      if (lesson.content.trim()) body.push(lesson.content.trim(), '');
      if (lesson.resources.length > 0) {
        body.push('**Материалы:**', '');
        for (const resource of lesson.resources) {
          body.push(`- [${resource.title}](${resource.url})`);
        }
        body.push('');
      }
    });
  });

  const blocks = progress?.blocks ?? [];
  if (blocks.length > 0) {
    body.push('', '## Мои блоки', '');
    for (const block of blocks) {
      body.push(`### ${block.title}`, '', block.content.trim(), '');
    }
  }

  meta.push(`**Прогресс:** ${completed} из ${total}`);
  lines.push(meta.join('  \n'), '', '---', ...body);
  return `${lines.join('\n').trimEnd()}\n`;
}

export function safeFileName(title: string): string {
  const base = title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'course';
}
