import type { AppState, Course, CourseProgress } from '../types';
import type { NoteItem } from './notes';
import type { ValidationIssue } from './validate';
import { emptyState, normalizeCourse, normalizeProgress } from './store';

export const BACKUP_SCHEMA = 'pointer-backup/v2';
export const BACKUP_SCHEMA_V1 = 'pointer-backup/v1';
export const BACKUP_VERSION = 2;
export const MAX_BACKUP_CHARS = 10_000_000;

const MAX_ISSUES = 30;
const LESSON_TYPES = new Set(['reading', 'video', 'exercise', 'quiz', 'project', 'resource']);

export type BackupMode = 'replace' | 'add';

export interface BackupPreview {
  version: number;
  exportedAt?: string;
  courses: number;
  lessons: number;
  notes: number;
  annotations: number;
  scheduleEntries: number;
  warnings: string[];
}

export type BackupParseResult =
  | { ok: true; state: AppState; preview: BackupPreview; sourceVersion: number }
  | { ok: false; issues: ValidationIssue[] };

interface IssueCollector {
  issues: ValidationIssue[];
  add(path: string, message: string): void;
}

function createCollector(): IssueCollector {
  const issues: ValidationIssue[] = [];
  return {
    issues,
    add(path, message) {
      if (issues.length < MAX_ISSUES) issues.push({ path, message });
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateNoteItems(value: unknown, path: string, issues: IssueCollector): void {
  if (!Array.isArray(value)) {
    issues.add(path, 'Ожидается массив заметок.');
    return;
  }
  value.forEach((item, index) => {
    const itemPath = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.add(itemPath, 'Заметка должна быть объектом.');
      return;
    }
    if (typeof item.id !== 'string' || !item.id) {
      issues.add(`${itemPath}.id`, 'У заметки должен быть строковый id.');
    }
    if (typeof item.text !== 'string') {
      issues.add(`${itemPath}.text`, 'Текст заметки должен быть строкой.');
    }
    if (!isFiniteNumber(item.createdAt)) {
      issues.add(`${itemPath}.createdAt`, 'Дата создания заметки должна быть числом.');
    }
    if (!isFiniteNumber(item.updatedAt)) {
      issues.add(`${itemPath}.updatedAt`, 'Дата изменения заметки должна быть числом.');
    }
  });
}

function validateQuiz(value: unknown, path: string, issues: IssueCollector): void {
  if (!isRecord(value)) {
    issues.add(path, 'Тест должен быть объектом.');
    return;
  }
  if (!isFiniteNumber(value.pass_score)) {
    issues.add(`${path}.pass_score`, 'Порог прохождения должен быть числом.');
  }
  if (!Array.isArray(value.questions)) {
    issues.add(`${path}.questions`, 'Вопросы теста должны быть массивом.');
    return;
  }
  value.questions.forEach((question, index) => {
    const questionPath = `${path}.questions[${index}]`;
    if (!isRecord(question)) {
      issues.add(questionPath, 'Вопрос теста должен быть объектом.');
      return;
    }
    if (typeof question.prompt !== 'string') {
      issues.add(`${questionPath}.prompt`, 'Формулировка вопроса должна быть строкой.');
    }
    if (
      !Array.isArray(question.options) ||
      !question.options.every((option) => typeof option === 'string')
    ) {
      issues.add(`${questionPath}.options`, 'Варианты ответа должны быть массивом строк.');
    }
    if (!isFiniteNumber(question.correct)) {
      issues.add(`${questionPath}.correct`, 'Номер правильного ответа должен быть числом.');
    }
    if (question.explanation !== undefined && typeof question.explanation !== 'string') {
      issues.add(`${questionPath}.explanation`, 'Объяснение должно быть строкой.');
    }
  });
}

function validateCourse(value: unknown, path: string, issues: IssueCollector): boolean {
  if (!isRecord(value)) {
    issues.add(path, 'Курс должен быть объектом.');
    return false;
  }
  let ok = true;
  if (typeof value.id !== 'string' || !value.id.trim()) {
    issues.add(`${path}.id`, 'У курса должен быть строковый id.');
    ok = false;
  }
  if (typeof value.title !== 'string' || !value.title.trim()) {
    issues.add(`${path}.title`, 'Название курса должно быть непустой строкой.');
    ok = false;
  }
  if (value.source !== undefined && value.source !== 'import' && value.source !== 'demo') {
    issues.add(`${path}.source`, 'Источник курса должен быть import или demo.');
    ok = false;
  }
  if (value.createdAt !== undefined && !isFiniteNumber(value.createdAt)) {
    issues.add(`${path}.createdAt`, 'Дата создания курса должна быть числом.');
    ok = false;
  }
  if (!Array.isArray(value.modules)) {
    issues.add(`${path}.modules`, 'Модули курса должны быть массивом.');
    return false;
  }
  if (value.modules.length === 0) {
    issues.add(`${path}.modules`, 'В курсе должен быть хотя бы один модуль.');
    return false;
  }
  value.modules.forEach((module, moduleIndex) => {
    const modulePath = `${path}.modules[${moduleIndex}]`;
    if (!isRecord(module)) {
      issues.add(modulePath, 'Модуль должен быть объектом.');
      ok = false;
      return;
    }
    if (typeof module.title !== 'string' || !module.title.trim()) {
      issues.add(`${modulePath}.title`, 'Название модуля должно быть непустой строкой.');
      ok = false;
    }
    if (module.description !== undefined && typeof module.description !== 'string') {
      issues.add(`${modulePath}.description`, 'Описание модуля должно быть строкой.');
      ok = false;
    }
    if (!Array.isArray(module.lessons)) {
      issues.add(`${modulePath}.lessons`, 'Уроки модуля должны быть массивом.');
      ok = false;
      return;
    }
    module.lessons.forEach((lesson, lessonIndex) => {
      const lessonPath = `${modulePath}.lessons[${lessonIndex}]`;
      if (!isRecord(lesson)) {
        issues.add(lessonPath, 'Урок должен быть объектом.');
        ok = false;
        return;
      }
      if (typeof lesson.title !== 'string' || !lesson.title.trim()) {
        issues.add(`${lessonPath}.title`, 'Название урока должно быть непустой строкой.');
        ok = false;
      }
      if (typeof lesson.type !== 'string' || !LESSON_TYPES.has(lesson.type)) {
        issues.add(
          `${lessonPath}.type`,
          'Тип урока должен быть reading, video, exercise, quiz, project или resource.',
        );
        ok = false;
      }
      if (!isFiniteNumber(lesson.estimated_minutes) || lesson.estimated_minutes < 0) {
        issues.add(`${lessonPath}.estimated_minutes`, 'Длительность урока должна быть неотрицательным числом.');
        ok = false;
      }
      if (lesson.content !== undefined && typeof lesson.content !== 'string') {
        issues.add(`${lessonPath}.content`, 'Содержимое урока должно быть строкой.');
        ok = false;
      }
      if (lesson.resources !== undefined) {
        if (!Array.isArray(lesson.resources)) {
          issues.add(`${lessonPath}.resources`, 'Ресурсы урока должны быть массивом.');
          ok = false;
        } else {
          lesson.resources.forEach((resource, resourceIndex) => {
            const resourcePath = `${lessonPath}.resources[${resourceIndex}]`;
            if (
              !isRecord(resource) ||
              typeof resource.title !== 'string' ||
              typeof resource.url !== 'string'
            ) {
              issues.add(resourcePath, 'Ресурс должен содержать строковые title и url.');
              ok = false;
            }
          });
        }
      }
      if (lesson.quiz !== undefined) {
        validateQuiz(lesson.quiz, `${lessonPath}.quiz`, issues);
        ok = false;
      }
    });
  });
  return ok;
}

function validateProgress(value: unknown, path: string, issues: IssueCollector): void {
  if (!isRecord(value)) {
    issues.add(path, 'Прогресс курса должен быть объектом.');
    return;
  }
  if (value.done !== undefined) {
    if (!isRecord(value.done)) issues.add(`${path}.done`, 'Отметки уроков должны быть объектом.');
    else {
      for (const [key, done] of Object.entries(value.done)) {
        if (typeof done !== 'boolean') {
          issues.add(`${path}.done["${key}"]`, 'Отметка урока должна быть true или false.');
        }
      }
    }
  }
  if (value.notes !== undefined) {
    if (!isRecord(value.notes)) issues.add(`${path}.notes`, 'Заметки уроков должны быть объектом.');
    else {
      for (const [key, note] of Object.entries(value.notes)) {
        if (typeof note !== 'string') {
          issues.add(`${path}.notes["${key}"]`, 'Заметка урока должна быть строкой.');
        }
      }
    }
  }
  if (value.lessonNoteItems !== undefined) {
    if (!isRecord(value.lessonNoteItems)) {
      issues.add(`${path}.lessonNoteItems`, 'Дополнительные заметки уроков должны быть объектом.');
    } else {
      for (const [key, items] of Object.entries(value.lessonNoteItems)) {
        validateNoteItems(items, `${path}.lessonNoteItems["${key}"]`, issues);
      }
    }
  }
  if (value.courseNote !== undefined && typeof value.courseNote !== 'string') {
    issues.add(`${path}.courseNote`, 'Заметка курса должна быть строкой.');
  }
  if (value.courseNoteItems !== undefined) {
    validateNoteItems(value.courseNoteItems, `${path}.courseNoteItems`, issues);
  }
  if (value.blocks !== undefined) {
    if (!Array.isArray(value.blocks)) issues.add(`${path}.blocks`, 'Блоки курса должны быть массивом.');
    else {
      value.blocks.forEach((block, index) => {
        const blockPath = `${path}.blocks[${index}]`;
        if (
          !isRecord(block) ||
          typeof block.id !== 'string' ||
          typeof block.title !== 'string' ||
          typeof block.content !== 'string'
        ) {
          issues.add(blockPath, 'Блок должен содержать строковые id, title и content.');
          return;
        }
        if (block.createdAt !== undefined && !isFiniteNumber(block.createdAt)) {
          issues.add(`${blockPath}.createdAt`, 'Дата создания блока должна быть числом.');
        }
      });
    }
  }
  if (value.quiz !== undefined) {
    if (!isRecord(value.quiz)) issues.add(`${path}.quiz`, 'Результаты тестов должны быть объектом.');
    else {
      for (const [key, result] of Object.entries(value.quiz)) {
        const resultPath = `${path}.quiz["${key}"]`;
        if (
          !isRecord(result) ||
          !isFiniteNumber(result.bestScore) ||
          !isFiniteNumber(result.lastScore) ||
          !isFiniteNumber(result.attempts) ||
          typeof result.passed !== 'boolean'
        ) {
          issues.add(resultPath, 'Результат теста должен содержать числа bestScore, lastScore, attempts и boolean passed.');
        } else if (result.updatedAt !== undefined && !isFiniteNumber(result.updatedAt)) {
          issues.add(`${resultPath}.updatedAt`, 'Время результата теста должно быть числом.');
        }
      }
    }
  }
  if (value.doneAt !== undefined) {
    if (!isRecord(value.doneAt)) issues.add(`${path}.doneAt`, 'Даты завершения уроков должны быть объектом.');
    else {
      for (const [key, timestamp] of Object.entries(value.doneAt)) {
        if (!isFiniteNumber(timestamp)) {
          issues.add(`${path}.doneAt["${key}"]`, 'Дата завершения урока должна быть числом.');
        }
      }
    }
  }
  if (value.term !== undefined) {
    if (
      !isRecord(value.term) ||
      !isIsoDate(value.term.start) ||
      !isIsoDate(value.term.deadline) ||
      value.term.start > value.term.deadline
    ) {
      issues.add(`${path}.term`, 'Срок курса должен содержать даты start и deadline в формате YYYY-MM-DD, start не позже deadline.');
    }
  }
  if (value.lastOpenedAt !== undefined && !isFiniteNumber(value.lastOpenedAt)) {
    issues.add(`${path}.lastOpenedAt`, 'Время последнего открытия должно быть числом.');
  }
  if (value.readingPositions !== undefined) {
    if (!isRecord(value.readingPositions)) {
      issues.add(`${path}.readingPositions`, 'Позиции чтения должны быть объектом.');
    } else {
      for (const [key, position] of Object.entries(value.readingPositions)) {
        if (!isFiniteNumber(position) || position < 0) {
          issues.add(`${path}.readingPositions["${key}"]`, 'Позиция чтения должна быть неотрицательным числом.');
        }
      }
    }
  }
  if (value.annotations !== undefined) {
    if (!Array.isArray(value.annotations)) {
      issues.add(`${path}.annotations`, 'Аннотации должны быть массивом.');
    } else {
      value.annotations.forEach((annotation, index) => {
        const annotationPath = `${path}.annotations[${index}]`;
        if (
          !isRecord(annotation) ||
          typeof annotation.id !== 'string' ||
          typeof annotation.lessonKey !== 'string' ||
          !isFiniteNumber(annotation.blockIndex) ||
          typeof annotation.selectedText !== 'string' ||
          !isFiniteNumber(annotation.startOffset) ||
          !isFiniteNumber(annotation.endOffset) ||
          (annotation.type !== 'highlight' && annotation.type !== 'note') ||
          !isFiniteNumber(annotation.createdAt) ||
          !isFiniteNumber(annotation.updatedAt)
        ) {
          issues.add(annotationPath, 'Аннотация повреждена: проверьте id, lessonKey, blockIndex, offsets, type и даты.');
        } else if (annotation.noteText !== undefined && typeof annotation.noteText !== 'string') {
          issues.add(`${annotationPath}.noteText`, 'Текст заметки аннотации должен быть строкой.');
        }
      });
    }
  }
}

function countNotes(progress: CourseProgress): number {
  let count = 0;
  if (progress.courseNote?.trim()) count += 1;
  count += (progress.courseNoteItems ?? []).filter((item) => item.text.trim()).length;
  count += Object.values(progress.notes).filter((text) => text.trim()).length;
  for (const items of Object.values(progress.lessonNoteItems ?? {})) {
    count += (items as NoteItem[]).filter((item) => item.text.trim()).length;
  }
  count += (progress.annotations ?? []).filter(
    (annotation) => annotation.type === 'note' && annotation.noteText?.trim(),
  ).length;
  return count;
}

export function previewState(state: AppState, version = BACKUP_VERSION, exportedAt?: string): BackupPreview {
  const courseIds = new Set(state.courses.map((course) => course.id));
  const lessons = state.courses.reduce(
    (sum, course) => sum + course.modules.reduce((moduleSum, module) => moduleSum + module.lessons.length, 0),
    0,
  );
  const notes = Object.values(state.progress).reduce((sum, progress) => sum + countNotes(progress), 0);
  const annotations = Object.values(state.progress).reduce(
    (sum, progress) => sum + (progress.annotations?.length ?? 0),
    0,
  );
  const warnings: string[] = [];
  const missingProgress = state.courses.filter((course) => !state.progress[course.id]).length;
  if (missingProgress > 0) {
    warnings.push(`Без сохранённого прогресса: ${missingProgress} ${missingProgress === 1 ? 'курс' : 'курсов'}.`);
  }
  const orphanProgress = Object.keys(state.progress).filter((courseId) => !courseIds.has(courseId)).length;
  if (orphanProgress > 0) {
    warnings.push(`Записей прогресса без курса: ${orphanProgress}.`);
  }
  const scheduleEntries = Object.entries(state.schedule);
  const orphanSchedule = scheduleEntries.filter(([key]) => {
    const courseId = key.split('::')[0];
    return !courseIds.has(courseId);
  }).length;
  if (orphanSchedule > 0) {
    warnings.push(`Записей расписания без курса: ${orphanSchedule}.`);
  }
  return {
    version,
    ...(exportedAt ? { exportedAt } : {}),
    courses: state.courses.length,
    lessons,
    notes,
    annotations,
    scheduleEntries: scheduleEntries.length,
    warnings,
  };
}

function failed(issues: ValidationIssue[]): BackupParseResult {
  return { ok: false, issues: issues.length > 0 ? issues : [{ path: '$', message: 'Не удалось проверить резервную копию.' }] };
}

export function parseBackupText(text: string): BackupParseResult {
  if (typeof text !== 'string') {
    return failed([{ path: '$', message: 'Резервная копия должна быть текстом JSON.' }]);
  }
  if (text.length > MAX_BACKUP_CHARS) {
    return failed([{ path: '$', message: 'Файл слишком большой для резервной копии.' }]);
  }
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return failed([{ path: '$', message: 'Файл резервной копии пуст.' }]);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned) as unknown;
  } catch {
    return failed([{ path: '$', message: 'Это не корректный JSON: проверьте файл резервной копии.' }]);
  }

  const issues = createCollector();
  if (!isRecord(parsed)) {
    return failed([{ path: '$', message: 'Корень резервной копии должен быть объектом.' }]);
  }

  let version: number | null = null;
  if (parsed.schema === BACKUP_SCHEMA_V1) version = 1;
  else if (parsed.schema === BACKUP_SCHEMA) {
    if (parsed.version === BACKUP_VERSION) version = BACKUP_VERSION;
    else {
      issues.add(
        'version',
        `Для формата ${BACKUP_SCHEMA} поддерживается version ${BACKUP_VERSION}, получено ${String(parsed.version)}.`,
      );
    }
  } else {
    issues.add('schema', `Ожидается schema «${BACKUP_SCHEMA}» или «${BACKUP_SCHEMA_V1}».`);
  }

  if (parsed.exportedAt !== undefined && typeof parsed.exportedAt !== 'string') {
    issues.add('exportedAt', 'Дата экспорта должна быть строкой ISO.');
  }
  if (!Array.isArray(parsed.courses)) {
    issues.add('courses', 'Курсы должны быть массивом.');
  } else {
    parsed.courses.forEach((course, index) => {
      const coursePath = `courses[${index}]`;
      if (!validateCourse(course, coursePath, issues)) {
        // Ошибки уже добавлены в коллектор, но курс может остаться валидным после нормализации.
      }
    });
  }
  if (parsed.progress !== undefined && !isRecord(parsed.progress)) {
    issues.add('progress', 'Прогресс должен быть объектом, где ключ — id курса.');
  } else if (isRecord(parsed.progress)) {
    for (const [courseId, value] of Object.entries(parsed.progress)) {
      validateProgress(value, `progress["${courseId}"]`, issues);
    }
  }
  if (parsed.schedule !== undefined && !isRecord(parsed.schedule)) {
    issues.add('schedule', 'Расписание должно быть объектом.');
  } else if (isRecord(parsed.schedule)) {
    for (const [key, value] of Object.entries(parsed.schedule)) {
      if (!isIsoDate(value)) {
        issues.add(`schedule["${key}"]`, 'Дата расписания должна быть в формате YYYY-MM-DD.');
      }
    }
  }

  if (issues.issues.length > 0 || version === null) return failed(issues.issues);

  const courses: Course[] = [];
  (parsed.courses as unknown[]).forEach((raw, index) => {
    const course = normalizeCourse(raw);
    if (course) courses.push(course);
    else issues.add(`courses[${index}]`, 'Курс не удалось нормализовать.');
  });
  if (issues.issues.length > 0) return failed(issues.issues);

  const progress: Record<string, CourseProgress> = {};
  if (isRecord(parsed.progress)) {
    for (const [courseId, value] of Object.entries(parsed.progress)) {
      progress[courseId] = normalizeProgress(value);
    }
  }
  const schedule: Record<string, string> = {};
  if (isRecord(parsed.schedule)) {
    for (const [key, value] of Object.entries(parsed.schedule)) {
      if (typeof value === 'string') schedule[key] = value;
    }
  }
  const state: AppState = { courses, progress, schedule };
  return {
    ok: true,
    state,
    preview: previewState(state, version, typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined),
    sourceVersion: version,
  };
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `course-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Применяет уже проверенную копию к текущему состоянию. Replace полностью заменяет набор данных. */
export function applyBackup(
  current: AppState,
  incoming: AppState,
  mode: BackupMode,
  makeId: () => string = newId,
): AppState {
  if (mode === 'replace') {
    return {
      courses: incoming.courses.map((course) => ({ ...structuredClone(course) })),
      progress: structuredClone(incoming.progress),
      schedule: { ...incoming.schedule },
    };
  }

  const usedCourseIds = new Set(current.courses.map((course) => course.id));
  const usedProgressIds = new Set(Object.keys(current.progress));
  const idMap = new Map<string, string>();
  const addedCourses: Course[] = [];

  for (const course of incoming.courses) {
    let targetId = course.id;
    if (usedCourseIds.has(targetId) || usedProgressIds.has(targetId)) {
      targetId = makeId();
      let attempts = 0;
      while (usedCourseIds.has(targetId) || usedProgressIds.has(targetId)) {
        targetId = makeId();
        attempts += 1;
        if (attempts > 100) throw new Error('Не удалось подобрать уникальный id для курса из резервной копии.');
      }
    }
    usedCourseIds.add(targetId);
    idMap.set(course.id, targetId);
    addedCourses.push({ ...structuredClone(course), id: targetId });
  }

  const progress = { ...current.progress };
  for (const [oldId, targetId] of idMap) {
    if (incoming.progress[oldId]) progress[targetId] = structuredClone(incoming.progress[oldId]);
  }

  const schedule = { ...current.schedule };
  for (const [key, iso] of Object.entries(incoming.schedule)) {
    const separator = key.indexOf('::');
    if (separator <= 0) continue;
    const oldCourseId = key.slice(0, separator);
    const lessonKey = key.slice(separator + 2);
    const targetId = idMap.get(oldCourseId);
    if (targetId) schedule[`${targetId}::${lessonKey}`] = iso;
  }

  return {
    courses: [...current.courses, ...addedCourses],
    progress,
    schedule,
  };
}

export function backupStateForMode(current: AppState, incoming: AppState, mode: BackupMode): AppState {
  return applyBackup(current, incoming, mode);
}

export function backupFilename(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `pointer-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export { emptyState };
