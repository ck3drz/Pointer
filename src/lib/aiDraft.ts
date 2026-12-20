import type { CourseBlueprint } from '../types';
import type { StorageLike } from './store';
import type { SkeletonPromptInput } from './prompt';
import { validateBlueprint } from './validate';

const DESCRIPTION_KEY = 'pointer/ai-description/v1';
const DRAFT_KEY = 'pointer/ai-draft/v1';

function defaultStorage(): StorageLike | undefined {
  return typeof window === 'undefined' ? undefined : window.sessionStorage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(source: Record<string, unknown>, key: string): string | undefined {
  return typeof source[key] === 'string' ? (source[key] as string) : undefined;
}

export interface StoredAiDraft {
  blueprint: CourseBlueprint;
  skeletonReady: boolean;
}

/** Восстанавливает описание курса после перехода на другую страницу или перезагрузки вкладки. */
export function loadCourseDescription(
  storage: StorageLike | undefined = defaultStorage(),
): SkeletonPromptInput | null {
  if (!storage) return null;
  let parsed: unknown;
  try {
    const raw = storage.getItem(DESCRIPTION_KEY);
    if (!raw) return null;
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const topic = stringField(parsed, 'topic');
  if (topic === undefined) return null;

  const audience = stringField(parsed, 'audience');
  const goal = stringField(parsed, 'goal');
  const duration = stringField(parsed, 'duration');
  const hoursPerWeek = stringField(parsed, 'hoursPerWeek');
  return {
    topic,
    ...(audience !== undefined ? { audience } : {}),
    ...(goal !== undefined ? { goal } : {}),
    ...(duration !== undefined ? { duration } : {}),
    ...(hoursPerWeek !== undefined ? { hoursPerWeek } : {}),
  };
}

export function saveCourseDescription(
  value: SkeletonPromptInput,
  storage: StorageLike | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(DESCRIPTION_KEY, JSON.stringify(value));
  } catch {
    // sessionStorage может быть недоступен или переполнен — форма продолжает работать в памяти.
  }
}

/** Загружает сохранённый черновик каркаса, отклоняя повреждённые данные. */
export function loadAiDraft(
  storage: StorageLike | undefined = defaultStorage(),
): StoredAiDraft | null {
  if (!storage) return null;
  let parsed: unknown;
  try {
    const raw = storage.getItem(DRAFT_KEY);
    if (!raw) return null;
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const result = validateBlueprint(parsed.blueprint);
  if (!result.ok) return null;
  return {
    blueprint: result.course,
    skeletonReady: parsed.skeletonReady !== false,
  };
}

export function saveAiDraft(
  draft: StoredAiDraft,
  storage: StorageLike | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Переполненный sessionStorage не должен ломать генерацию.
  }
}

export function clearAiDraft(storage: StorageLike | undefined = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(DRAFT_KEY);
  } catch {
    // Хранилище недоступно — удалять нечего.
  }
}
