import type { Lesson } from '../types';
import { lessonQualityNotes } from './courseQuality';
import { parseLessonMaterial, type LessonPatch } from './lessonMaterial';
import type { ValidationIssue } from './validate';

export type LessonFixStatus = 'pending' | 'applied' | 'rejected';

export interface LessonFixProposal {
  patch: LessonPatch;
  changed: string[];
  warnings: string[];
  status: LessonFixStatus;
}

export type LessonFixParseResult =
  | { ok: true; proposal: LessonFixProposal }
  | { ok: false; message: string; issues?: ValidationIssue[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function qualityMessages(lesson: Lesson): string[] {
  return lessonQualityNotes(lesson).map((note) => note.message);
}

export function applyLessonPatchToLesson(lesson: Lesson, patch: LessonPatch): Lesson {
  return {
    ...lesson,
    content: patch.content,
    resources: patch.resources ?? lesson.resources,
    ...(patch.quiz ? { quiz: patch.quiz } : {}),
    ...(patch.skills ? { skills: patch.skills } : {}),
  };
}

export function describeLessonChanges(lesson: Lesson, patch: LessonPatch): string[] {
  const next = applyLessonPatchToLesson(lesson, patch);
  const changed: string[] = [];
  if (next.content !== lesson.content) changed.push('текст урока');
  if (JSON.stringify(next.resources) !== JSON.stringify(lesson.resources)) changed.push('ссылки');
  if (JSON.stringify(next.quiz ?? null) !== JSON.stringify(lesson.quiz ?? null)) changed.push('тест');
  if (JSON.stringify(next.skills ?? []) !== JSON.stringify(lesson.skills ?? [])) changed.push('навыки');
  return changed;
}

export function parseLessonFixResponse(raw: string, lesson: Lesson): LessonFixParseResult {
  const result = parseLessonMaterial(raw);
  if (!result.ok) {
    return {
      ok: false,
      message: 'Не удалось разобрать предложенное исправление.',
      issues: result.issues,
    };
  }
  if (!result.patch.content.trim()) {
    return {
      ok: false,
      message: 'Модель вернула пустой текст урока.',
      issues: [{ path: 'content', message: 'Содержание урока не может быть пустым.' }],
    };
  }

  const changed = describeLessonChanges(lesson, result.patch);
  if (changed.length === 0) {
    return { ok: false, message: 'Модель не предложила изменений в уроке.' };
  }

  const nextLesson = applyLessonPatchToLesson(lesson, result.patch);
  return {
    ok: true,
    proposal: {
      patch: result.patch,
      changed,
      warnings: qualityMessages(nextLesson),
      status: 'pending',
    },
  };
}

export function sanitizeLessonFixProposal(value: unknown): LessonFixProposal | undefined {
  if (!isRecord(value)) return undefined;
  if (value.status !== 'pending' && value.status !== 'applied' && value.status !== 'rejected') {
    return undefined;
  }
  if (!isRecord(value.patch) || typeof value.patch.content !== 'string') return undefined;

  const parsed = parseLessonMaterial(JSON.stringify(value.patch));
  if (!parsed.ok || !parsed.patch.content.trim()) return undefined;

  const changed = Array.isArray(value.changed)
    ? value.changed.filter((item): item is string => typeof item === 'string').slice(0, 8)
    : [];
  const warnings = Array.isArray(value.warnings)
    ? value.warnings.filter((item): item is string => typeof item === 'string').slice(0, 20)
    : [];

  return {
    patch: parsed.patch,
    changed,
    warnings,
    status: value.status,
  };
}
