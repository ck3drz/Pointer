import type { CourseBlueprint } from '../types';
import type { ChatTokenUsage } from './aiApi';
import type { StorageLike } from './store';
import type { SkeletonPromptInput } from './prompt';
import { validateBlueprint } from './validate';

const DESCRIPTION_KEY = 'pointer/ai-description/v1';
const DRAFT_KEY = 'pointer/ai-draft/v1';
const SESSION_TOTALS_KEY = 'pointer/ai-session-totals/v1';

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

export interface AiSessionTotals {
  elapsedMs: number;
  usage?: ChatTokenUsage;
  usagePartial?: boolean;
  operations: number;
}

function nonNegativeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function parseUsage(value: unknown): ChatTokenUsage | undefined {
  if (!isRecord(value)) return undefined;
  const promptTokens = nonNegativeNumber(value.promptTokens);
  const completionTokens = nonNegativeNumber(value.completionTokens);
  const totalTokens = nonNegativeNumber(value.totalTokens);
  const cost = nonNegativeNumber(value.cost);
  const usage: ChatTokenUsage = {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
    ...(cost !== undefined ? { cost } : {}),
  };
  return Object.keys(usage).length > 0 ? usage : undefined;
}

/** Восстанавливает накопленные метрики вкладки, отклоняя повреждённые поля. */
export function loadAiSessionTotals(
  storage: StorageLike | undefined = defaultStorage(),
): AiSessionTotals | null {
  if (!storage) return null;
  let parsed: unknown;
  try {
    const raw = storage.getItem(SESSION_TOTALS_KEY);
    if (!raw) return null;
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const elapsedMs = nonNegativeNumber(parsed.elapsedMs);
  const operations = nonNegativeNumber(parsed.operations);
  if (elapsedMs === undefined || operations === undefined || !Number.isInteger(operations)) {
    return null;
  }
  const usage = parseUsage(parsed.usage);
  return {
    elapsedMs,
    operations,
    ...(usage ? { usage } : {}),
    ...(parsed.usagePartial === true ? { usagePartial: true } : {}),
  };
}

export function saveAiSessionTotals(
  totals: AiSessionTotals,
  storage: StorageLike | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(SESSION_TOTALS_KEY, JSON.stringify(totals));
  } catch {
    // Переполненный sessionStorage не должен ломать генерацию.
  }
}

export function clearAiSessionTotals(storage: StorageLike | undefined = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SESSION_TOTALS_KEY);
  } catch {
    // Хранилище недоступно — удалять нечего.
  }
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
