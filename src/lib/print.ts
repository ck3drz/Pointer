import type { Course, CourseProgress } from '../types';
import { lessonKey } from './plan';

/** Заметки урока для печати: основной текст и дополнительные заметки. */
export function lessonPrintNotes(progress: CourseProgress | undefined, key: string): string[] {
  if (!progress) return [];
  const notes: string[] = [];
  const primary = progress.notes[key]?.trim();
  if (primary) notes.push(primary);
  for (const item of progress.lessonNoteItems?.[key] ?? []) {
    const text = item.text.trim();
    if (text) notes.push(text);
  }
  return notes;
}

/** Заметки курса для печати: основной текст и дополнительные заметки. */
export function coursePrintNotes(progress: CourseProgress | undefined): string[] {
  if (!progress) return [];
  const notes: string[] = [];
  const primary = progress.courseNote?.trim();
  if (primary) notes.push(primary);
  for (const item of progress.courseNoteItems ?? []) {
    const text = item.text.trim();
    if (text) notes.push(text);
  }
  return notes;
}

/** Есть ли в курсе заметки или свои блоки, которые можно добавить в печать. */
export function hasPrintExtras(course: Course, progress: CourseProgress | undefined): boolean {
  if (!progress) return false;
  if (coursePrintNotes(progress).length > 0 || (progress.blocks?.length ?? 0) > 0) return true;
  return course.modules.some((module, moduleIndex) =>
    module.lessons.some(
      (_, lessonIndex) => lessonPrintNotes(progress, lessonKey(moduleIndex, lessonIndex)).length > 0,
    ),
  );
}
