import type { CourseBlueprint, Lesson } from '../types';
import { AiApiError, type ChatFn, type ChatMessage, type ChatTokenUsage } from './aiApi';
import type { LessonPatch } from './lessonMaterial';
import { buildLessonPrompt, parseLessonMaterial } from './lessonMaterial';
import {
  buildCourseRepairPrompt,
  buildSkeletonPrompt,
  type PromptFeedback,
  type SkeletonPromptInput,
} from './prompt';
import { parseBlueprintText, type ValidationIssue } from './validate';

export interface AiGenerationOptions {
  model: string;
  signal?: AbortSignal;
  maxAttempts?: number;
  onRetry?: (info: { delayMs: number; error: AiApiError }) => void;
}

export interface SkeletonGenerationResult {
  blueprint: CourseBlueprint;
  warnings: string[];
  attempts: number;
  usage?: ChatTokenUsage;
}

export interface LessonGenerationResult {
  patch: LessonPatch;
  warnings: string[];
  attempts: number;
  usage?: ChatTokenUsage;
}

export interface BlueprintLesson {
  moduleIndex: number;
  lessonIndex: number;
  moduleTitle: string;
  lesson: Lesson;
}

export class AiGenerationError extends Error {
  readonly issues: ValidationIssue[];
  readonly raw: string;
  /** Токены, потраченные на неудачные попытки, если провайдер их вернул. */
  readonly usage?: ChatTokenUsage;
  readonly attempts?: number;

  constructor(
    message: string,
    issues: ValidationIssue[] = [],
    raw = '',
    details: { usage?: ChatTokenUsage; attempts?: number } = {},
  ) {
    super(message);
    this.name = 'AiGenerationError';
    this.issues = issues;
    this.raw = raw;
    this.usage = details.usage;
    this.attempts = details.attempts;
  }
}

/** Складывает usage нескольких запросов; незаполненные поля не выдумываются. */
export function sumUsage(
  current: ChatTokenUsage | undefined,
  next: ChatTokenUsage | undefined,
): ChatTokenUsage | undefined {
  if (!current) return next;
  if (!next) return current;
  const sumField = (left?: number, right?: number) =>
    left === undefined || right === undefined ? undefined : left + right;
  const result: ChatTokenUsage = {};
  const promptTokens = sumField(current.promptTokens, next.promptTokens);
  const completionTokens = sumField(current.completionTokens, next.completionTokens);
  const totalTokens = sumField(current.totalTokens, next.totalTokens);
  const cost = sumField(current.cost, next.cost);
  if (promptTokens !== undefined) result.promptTokens = promptTokens;
  if (completionTokens !== undefined) result.completionTokens = completionTokens;
  if (totalTokens !== undefined) result.totalTokens = totalTokens;
  if (cost !== undefined) result.cost = cost;
  return Object.keys(result).length > 0 ? result : undefined;
}

function aiErrorHint(error: AiApiError): string {
  const provider = error.provider ? ` (${error.provider})` : '';
  if (error.status === 401) return 'Ключ не принят. Проверьте его в настройках провайдера.';
  if (error.status === 402) return 'На счёте провайдера закончились средства.';
  if (error.status === 403) return 'Провайдер запретил запрос. Проверьте ключ и доступ к модели.';
  if (error.status === 429) {
    const wait = error.retryAfter
      ? `Повторите примерно через ${error.retryAfter} с.`
      : 'Подождите 1–5 минут.';
    return `Лимит запросов${provider}. ${wait} Можно выбрать другую модель или провайдера.`;
  }
  if (error.status === 404) return 'Модель не найдена. Проверьте её ID в кабинете провайдера.';
  if (error.status === 0 || error.status === 200) return '';
  return `${error.providerLabel} вернул ошибку ${error.status}${provider}.`;
}

/** Короткое объяснение, почему запрос повторяется автоматически. */
export function retryReason(error: AiApiError): string {
  if (error.status === 429) return 'Провайдер ограничил запросы.';
  if (error.status === 200) return 'Модель вернула пустой ответ.';
  return 'Провайдер ответил ошибкой.';
}

export function describeAiError(error: unknown): {
  message: string;
  issues: ValidationIssue[];
} {
  if (error instanceof AiGenerationError) {
    return { message: error.message, issues: error.issues };
  }
  if (error instanceof AiApiError) {
    const detail = error.status === 429 ? '' : error.message;
    return { message: `${aiErrorHint(error)} ${detail}`.trim(), issues: [] };
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return { message: 'Генерация остановлена.', issues: [] };
  }
  return {
    message: error instanceof Error ? error.message : 'Неизвестная ошибка генерации.',
    issues: [],
  };
}

type Parsed<T> =
  | { ok: true; value: T; warnings: string[] }
  | { ok: false; issues: ValidationIssue[] };

function issueText(issues: ValidationIssue[]): string {
  return issues
    .slice(0, 12)
    .map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
    .join('\n');
}

function repairMessage(issues: ValidationIssue[]): string {
  return `Твой ответ не прошёл проверку. Исправь ошибки и верни ТОЛЬКО исправленный JSON без пояснений и markdown-обёртки.

Ошибки:
${issueText(issues)}`;
}

function abortError(): Error {
  const error = new Error('Генерация остановлена.');
  error.name = 'AbortError';
  return error;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    function onAbort() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(abortError());
    }

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function chatWithRetry(
  chat: ChatFn,
  request: Parameters<ChatFn>[0],
  options: AiGenerationOptions,
) {
  let retried = false;

  for (;;) {
    try {
      return await chat(request);
    } catch (error) {
      const retryable =
        error instanceof AiApiError &&
        (error.status === 429 || error.status >= 500 || error.retryable);
      if (retried || !retryable) throw error;

      const fallbackDelay = error.status === 200 ? 800 : 4000;
      const delayMs = Math.min(
        Math.max((error.retryAfter ?? fallbackDelay / 1000) * 1000, 0),
        15_000,
      );
      options.onRetry?.({ delayMs, error });
      await sleep(delayMs, options.signal);
      retried = true;
    }
  }
}

async function requestWithRepair<T>(
  chat: ChatFn,
  options: AiGenerationOptions,
  messages: ChatMessage[],
  parse: (raw: string) => Parsed<T>,
  label: string,
  maxTokens: number,
): Promise<{ value: T; warnings: string[]; attempts: number; usage?: ChatTokenUsage }> {
  const maxAttempts = options.maxAttempts ?? 3;
  let current = [...messages];
  let lastIssues: ValidationIssue[] = [];
  let lastRaw = '';
  let usageCount = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let cost = 0;
  let promptTokensComplete = true;
  let completionTokensComplete = true;
  let totalTokensComplete = true;
  let costComplete = true;

  function collectedUsage(): ChatTokenUsage | undefined {
    if (usageCount === 0) return undefined;
    const collected: ChatTokenUsage = {};
    if (promptTokensComplete) collected.promptTokens = promptTokens;
    if (completionTokensComplete) collected.completionTokens = completionTokens;
    if (totalTokensComplete) {
      collected.totalTokens = totalTokens;
    } else if (promptTokensComplete && completionTokensComplete) {
      collected.totalTokens = promptTokens + completionTokens;
    }
    if (costComplete && cost !== undefined) collected.cost = cost;
    return Object.keys(collected).length > 0 ? collected : undefined;
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const response = await chatWithRetry(
      chat,
      {
        model: options.model,
        messages: current,
        signal: options.signal,
        temperature: attempt === 1 ? 0.4 : 0.2,
        maxTokens,
      },
      options,
    );

    lastRaw = response.content;
    if (response.usage) {
      usageCount += 1;
      if (response.usage.promptTokens === undefined) promptTokensComplete = false;
      else promptTokens += response.usage.promptTokens;
      if (response.usage.completionTokens === undefined) completionTokensComplete = false;
      else completionTokens += response.usage.completionTokens;
      if (response.usage.totalTokens === undefined) totalTokensComplete = false;
      else totalTokens += response.usage.totalTokens;
      if (response.usage.cost === undefined) costComplete = false;
      else cost += response.usage.cost;
    }
    const parsed = parse(response.content);
    if (parsed.ok) {
      return {
        value: parsed.value,
        warnings: parsed.warnings,
        attempts: attempt,
        usage: collectedUsage(),
      };
    }

    lastIssues = parsed.issues;
    current = [
      ...current,
      { role: 'assistant', content: response.content },
      { role: 'user', content: repairMessage(parsed.issues) },
    ];
  }

  throw new AiGenerationError(
    `${label} не удалось получить за ${maxAttempts} попытки. Модель вернула ответ, который не прошёл валидацию.`,
    lastIssues,
    lastRaw,
    { usage: collectedUsage(), attempts: maxAttempts },
  );
}

function parseSkeleton(raw: string): Parsed<CourseBlueprint> {
  const result = parseBlueprintText(raw);
  if (!result.ok) return result;
  return { ok: true, value: result.course, warnings: result.warnings };
}

function parseLesson(raw: string): Parsed<LessonPatch> {
  const result = parseLessonMaterial(raw);
  if (!result.ok) return result;
  if (!result.patch.content.trim()) {
    return {
      ok: false,
      issues: [{ path: 'content', message: 'Модель вернула пустой материал урока.' }],
    };
  }
  return { ok: true, value: result.patch, warnings: result.warnings };
}

export function generateSkeleton(
  chat: ChatFn,
  input: SkeletonPromptInput,
  options: AiGenerationOptions,
): Promise<SkeletonGenerationResult> {
  return requestWithRepair(
    chat,
    options,
    [
      {
        role: 'system',
        content:
          'Ты помогаешь собрать учебный курс. Отвечай только валидным JSON по схеме course-blueprint/v1, без пояснений и markdown.',
      },
      { role: 'user', content: buildSkeletonPrompt(input) },
    ],
    parseSkeleton,
    'Каркас курса',
    4096,
  ).then((result) => ({
    blueprint: result.value,
    warnings: result.warnings,
    attempts: result.attempts,
    usage: result.usage,
  }));
}

export function repairCourse(
  chat: ChatFn,
  blueprint: CourseBlueprint,
  feedback: readonly PromptFeedback[],
  options: AiGenerationOptions,
): Promise<SkeletonGenerationResult> {
  return requestWithRepair(
    chat,
    options,
    [
      {
        role: 'system',
        content:
          'Ты редактор учебного курса. Верни только полный валидный JSON по схеме course-blueprint/v1.',
      },
      { role: 'user', content: buildCourseRepairPrompt(blueprint, feedback) },
    ],
    parseSkeleton,
    'Исправление замечаний',
    4096,
  ).then((result) => ({
    blueprint: result.value,
    warnings: result.warnings,
    attempts: result.attempts,
    usage: result.usage,
  }));
}

export function generateLesson(
  chat: ChatFn,
  blueprint: CourseBlueprint,
  moduleIndex: number,
  lessonIndex: number,
  options: AiGenerationOptions,
): Promise<LessonGenerationResult> {
  const expectedType = blueprint.modules[moduleIndex]?.lessons[lessonIndex]?.type;

  const parse = (raw: string): Parsed<LessonPatch> => {
    const result = parseLesson(raw);
    if (!result.ok) return result;
    if (expectedType === 'quiz' && !result.value.quiz) {
      return {
        ok: false,
        issues: [
          {
            path: 'quiz',
            message:
              'Для урока-теста нужен объект quiz с 3–5 вопросами, вариантами ответа и объяснениями.',
          },
        ],
      };
    }
    if (expectedType === 'quiz' && result.value.quiz) {
      const { questions } = result.value.quiz;
      if (questions.length < 3 || questions.length > 5) {
        return {
          ok: false,
          issues: [{ path: 'quiz.questions', message: 'В тесте должно быть 3–5 вопросов.' }],
        };
      }
      const unexplainedIndex = questions.findIndex((question) => !question.explanation?.trim());
      if (unexplainedIndex !== -1) {
        return {
          ok: false,
          issues: [{
            path: `quiz.questions[${unexplainedIndex}].explanation`,
            message: 'Добавь короткое объяснение, почему правильный ответ верен.',
          }],
        };
      }
    }
    return result;
  };

  return requestWithRepair(
    chat,
    options,
    [
      {
        role: 'system',
        content:
          'Ты автор учебного материала. Отвечай только валидным JSON одного урока или готовым Markdown без пояснений.',
      },
      { role: 'user', content: buildLessonPrompt(blueprint, moduleIndex, lessonIndex) },
    ],
    parse,
    'Материал урока',
    3500,
  ).then((result) => ({
    patch: result.value,
    warnings: result.warnings,
    attempts: result.attempts,
    usage: result.usage,
  }));
}

export function applyLessonPatchToBlueprint(
  blueprint: CourseBlueprint,
  moduleIndex: number,
  lessonIndex: number,
  patch: LessonPatch,
): CourseBlueprint {
  return {
    ...blueprint,
    modules: blueprint.modules.map((module, mi) => {
      if (mi !== moduleIndex) return module;
      return {
        ...module,
        lessons: module.lessons.map((lesson, li) => {
          if (li !== lessonIndex) return lesson;
          const next: Lesson = {
            ...lesson,
            content: patch.content,
          };
          if (patch.resources) next.resources = patch.resources;
          if (patch.quiz) next.quiz = patch.quiz;
          return next;
        }),
      };
    }),
  };
}

export function flattenBlueprintLessons(blueprint: CourseBlueprint): BlueprintLesson[] {
  return blueprint.modules.flatMap((module, moduleIndex) =>
    module.lessons.map((lesson, lessonIndex) => ({
      moduleIndex,
      lessonIndex,
      moduleTitle: module.title,
      lesson,
    })),
  );
}
