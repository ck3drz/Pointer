import { sanitizeAnnotations } from './annotations';
import { sanitizeNoteItems } from './notes';
import type { NoteItem } from './notes';
import type { AppState, Course, CourseBlueprint, CourseProgress, CourseTerm, CustomBlock, Quiz, QuizResult } from '../types';

export const STORAGE_KEY = 'pointer/state/v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function emptyProgress(): CourseProgress {
  return { done: {}, notes: {}, courseNote: '', blocks: [], quiz: {}, doneAt: {} };
}

export function emptyState(): AppState {
  return { courses: [], progress: {}, schedule: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeProgress(value: unknown): CourseProgress {
  const progress = emptyProgress();
  if (!isRecord(value)) return progress;

  if (isRecord(value.done)) {
    for (const [key, done] of Object.entries(value.done)) {
      if (done === true) progress.done[key] = true;
    }
  }
  if (isRecord(value.notes)) {
    for (const [key, note] of Object.entries(value.notes)) {
      if (typeof note === 'string' && note.trim()) progress.notes[key] = note;
    }
  }
  if (isRecord(value.lessonNoteItems)) {
    const lessonNoteItems: Record<string, NoteItem[]> = {};
    for (const [key, raw] of Object.entries(value.lessonNoteItems)) {
      const items = sanitizeNoteItems(raw).filter((item) => item.text.trim());
      if (items.length > 0) lessonNoteItems[key] = items;
    }
    if (Object.keys(lessonNoteItems).length > 0) progress.lessonNoteItems = lessonNoteItems;
  }
  if (typeof value.courseNote === 'string') progress.courseNote = value.courseNote;
  const courseNoteItems = sanitizeNoteItems(value.courseNoteItems).filter((item) => item.text.trim());
  if (courseNoteItems.length > 0) progress.courseNoteItems = courseNoteItems;
  if (Array.isArray(value.blocks)) {
    progress.blocks = value.blocks.filter(
      (block): block is CustomBlock =>
        isRecord(block) &&
        typeof block.id === 'string' &&
        typeof block.title === 'string' &&
        typeof block.content === 'string',
    ).map((block) => ({
      id: block.id,
      title: block.title,
      content: block.content,
      createdAt: typeof block.createdAt === 'number' ? block.createdAt : Date.now(),
    }));
  }
  if (isRecord(value.doneAt)) {
    progress.doneAt = {};
    for (const [key, timestamp] of Object.entries(value.doneAt)) {
      if (typeof timestamp === 'number') progress.doneAt[key] = timestamp;
    }
  }
  const annotations = sanitizeAnnotations(value.annotations);
  if (annotations.length > 0) progress.annotations = annotations;
  if (isRecord(value.term)) {
    const { start, deadline } = value.term;
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    if (typeof start === 'string' && typeof deadline === 'string' && iso.test(start) && iso.test(deadline) && start <= deadline) {
      progress.term = { start, deadline } satisfies CourseTerm;
    }
  }
  if (isRecord(value.quiz)) {
    progress.quiz = {};
    for (const [key, raw] of Object.entries(value.quiz)) {
      if (
        isRecord(raw) &&
        typeof raw.bestScore === 'number' &&
        typeof raw.lastScore === 'number' &&
        typeof raw.attempts === 'number' &&
        typeof raw.passed === 'boolean'
      ) {
        const result: QuizResult = {
          bestScore: raw.bestScore,
          lastScore: raw.lastScore,
          attempts: raw.attempts,
          passed: raw.passed,
          updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
        };
        progress.quiz[key] = result;
      }
    }
  }
  if (typeof value.lastOpenedAt === 'number') progress.lastOpenedAt = value.lastOpenedAt;
  if (isRecord(value.readingPositions)) {
    const readingPositions: Record<string, number> = {};
    for (const [key, position] of Object.entries(value.readingPositions)) {
      if (typeof position === 'number' && Number.isFinite(position) && position >= 0) {
        readingPositions[key] = Math.round(position);
      }
    }
    if (Object.keys(readingPositions).length > 0) progress.readingPositions = readingPositions;
  }
  return progress;
}

function normalizeQuiz(value: unknown): Quiz | undefined {
  if (!isRecord(value) || typeof value.pass_score !== 'number') return undefined;
  if (!Array.isArray(value.questions)) return undefined;
  const questions = value.questions.filter(
    (question): question is Quiz['questions'][number] =>
      isRecord(question) &&
      typeof question.prompt === 'string' &&
      Array.isArray(question.options) &&
      question.options.every((option) => typeof option === 'string') &&
      typeof question.correct === 'number',
  );
  if (questions.length === 0) return undefined;
  return {
    pass_score: value.pass_score,
    questions: questions.map((question) => ({
      prompt: question.prompt,
      options: question.options,
      correct: question.correct,
      explanation: typeof question.explanation === 'string' ? question.explanation : undefined,
    })),
  };
}

export function normalizeCourse(value: unknown): Course | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !value.id) return null;
  if (typeof value.title !== 'string' || !value.title.trim()) return null;
  if (!Array.isArray(value.modules)) return null;

  const modules = value.modules.filter(
    (module): module is Course['modules'][number] =>
      isRecord(module) &&
      typeof module.title === 'string' &&
      Array.isArray(module.lessons) &&
      module.lessons.every(
        (lesson) =>
          isRecord(lesson) &&
          typeof lesson.title === 'string' &&
          typeof lesson.type === 'string' &&
          typeof lesson.estimated_minutes === 'number',
      ),
  );

  if (modules.length === 0) return null;

  return {
    schema: 'course-blueprint/v1',
    id: value.id,
    title: value.title,
    goal: typeof value.goal === 'string' ? value.goal : undefined,
    audience: typeof value.audience === 'string' ? value.audience : undefined,
    duration: typeof value.duration === 'string' ? value.duration : undefined,
    modules: modules.map((module) => ({
      title: module.title,
      description: typeof module.description === 'string' ? module.description : undefined,
      lessons: module.lessons.map((lesson) => {
        const skills = Array.isArray(lesson.skills)
          ? Array.from(
              new Set(
                lesson.skills
                  .filter((skill): skill is string => typeof skill === 'string')
                  .map((skill) => skill.trim())
                  .filter(Boolean)
                  .map((skill) => skill.slice(0, 300)),
              ),
            ).slice(0, 10)
          : [];
        return {
          title: lesson.title,
          type: lesson.type,
          estimated_minutes: lesson.estimated_minutes,
          content: typeof lesson.content === 'string' ? lesson.content : '',
          ...(normalizeQuiz(lesson.quiz) ? { quiz: normalizeQuiz(lesson.quiz) } : {}),
          resources: Array.isArray(lesson.resources)
            ? lesson.resources.filter(
                (resource): resource is { title: string; url: string } =>
                  isRecord(resource) &&
                  typeof resource.title === 'string' &&
                  typeof resource.url === 'string',
              )
            : [],
          ...(skills.length > 0 ? { skills } : {}),
        };
      }),
    })),
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now(),
    source: value.source === 'demo' ? 'demo' : 'import',
  };
}

export function loadState(storage?: StorageLike, key = STORAGE_KEY): AppState {
  const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
  if (!target) return emptyState();

  try {
    const raw = target.getItem(key);
    if (!raw) return emptyState();
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyState();

    const courses = Array.isArray(parsed.courses)
      ? parsed.courses.map(normalizeCourse).filter((course): course is Course => course !== null)
      : [];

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

    return { courses, progress, schedule };
  } catch {
    return emptyState();
  }
}

export function saveState(state: AppState, storage?: StorageLike, key = STORAGE_KEY): void {
  const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
  if (!target) return;
  target.setItem(key, JSON.stringify(state));
}

export function createCourse(blueprint: CourseBlueprint, source: Course['source']): Course {
  return {
    ...structuredClone(blueprint),
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `course-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    source,
  };
}

export function touchCourse(state: AppState, courseId: string): AppState {
  const progress = state.progress[courseId] ?? emptyProgress();
  return {
    ...state,
    progress: {
      ...state.progress,
      [courseId]: { ...progress, lastOpenedAt: Date.now() },
    },
  };
}
