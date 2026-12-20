import { describe, expect, it, vi } from 'vitest';
import { demoBlueprint } from '../data/demo';
import { AiApiError, type ChatFn, type ChatMessage } from './aiApi';
import {
  AiGenerationError,
  applyLessonPatchToBlueprint,
  flattenBlueprintLessons,
  generateLesson,
  mergeStructureRepair,
  repairCourse,
  repairCourseStructure,
  generateSkeleton,
  retryReason,
  sumUsage,
} from './aiGeneration';

function chatWith(responses: string[]): ChatFn {
  let index = 0;
  return async () => {
    const content = responses[Math.min(index, responses.length - 1)];
    index += 1;
    return { content, model: 'test/model' };
  };
}

describe('generateSkeleton', () => {
  it('возвращает каркас из валидного ответа', async () => {
    const result = await generateSkeleton(
      chatWith([JSON.stringify(demoBlueprint)]),
      { topic: 'Python' },
      { model: 'test/model' },
    );

    expect(result.attempts).toBe(1);
    expect(result.blueprint.title).toBe(demoBlueprint.title);
    expect(result.blueprint.modules).toHaveLength(4);
  });

  it('отправляет ошибки валидатора на повторное исправление', async () => {
    const calls: ChatMessage[][] = [];
    const responses = [
      JSON.stringify({ schema: 'course-blueprint/v1', title: 'Курс', modules: [] }),
      JSON.stringify(demoBlueprint),
    ];
    let index = 0;
    const chat: ChatFn = async (options) => {
      calls.push(options.messages);
      const content = responses[Math.min(index, responses.length - 1)];
      index += 1;
      return { content };
    };

    const result = await generateSkeleton(chat, { topic: 'Python' }, { model: 'test/model' });

    expect(result.attempts).toBe(2);
    expect(calls).toHaveLength(2);
    expect(calls[1].some((message) => message.content.includes('не прошёл проверку'))).toBe(true);
    expect(calls[1].some((message) => message.content.includes('modules'))).toBe(true);
  });

  it('повторяет запрос после лимита провайдера', async () => {
    let calls = 0;
    const delays: number[] = [];
    const chat: ChatFn = async () => {
      calls += 1;
      if (calls === 1) throw new AiApiError(429, 'Provider returned error', 0);
      return { content: JSON.stringify(demoBlueprint) };
    };

    const result = await generateSkeleton(chat, { topic: 'Python' }, {
      model: 'test/model',
      onRetry: ({ delayMs }) => delays.push(delayMs),
    });

    expect(result.attempts).toBe(1);
    expect(calls).toBe(2);
    expect(delays).toEqual([0]);
  });

  it('повторяет запрос, если провайдер вернул пустой ответ', async () => {
    let calls = 0;
    const delays: number[] = [];
    const chat: ChatFn = async () => {
      calls += 1;
      if (calls === 1) {
        throw new AiApiError(200, 'Модель вернула пустой ответ.', null, { retryable: true });
      }
      return { content: JSON.stringify(demoBlueprint) };
    };

    const result = await generateSkeleton(chat, { topic: 'Python' }, {
      model: 'test/model',
      onRetry: ({ delayMs }) => delays.push(delayMs),
    });

    expect(result.attempts).toBe(1);
    expect(calls).toBe(2);
    expect(delays).toEqual([800]);
  });

  it('складывает usage автоматического повтора провайдера', async () => {
    let calls = 0;
    const chat: ChatFn = async () => {
      calls += 1;
      if (calls === 1) {
        throw new AiApiError(429, 'Provider returned error', 0, {
          usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15, cost: 0.001 },
        });
      }
      return {
        content: JSON.stringify(demoBlueprint),
        usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30, cost: 0.002 },
      };
    };

    const result = await generateSkeleton(chat, { topic: 'Python' }, { model: 'test/model' });

    expect(calls).toBe(2);
    expect(result.attempts).toBe(1);
    expect(result.usage).toEqual({
      promptTokens: 30,
      completionTokens: 15,
      totalTokens: 45,
      cost: 0.003,
    });
  });

  it('сохраняет usage всех автоматических попыток, если повтор тоже упал', async () => {
    let calls = 0;
    const chat: ChatFn = async () => {
      calls += 1;
      if (calls === 1) {
        throw new AiApiError(429, 'Лимит запросов.', 0, {
          usage: { promptTokens: 10, completionTokens: 0, totalTokens: 10 },
        });
      }
      throw new AiApiError(401, 'Ключ не принят.', null, {
        usage: { promptTokens: 5, completionTokens: 0, totalTokens: 5 },
      });
    };

    await expect(
      generateSkeleton(chat, { topic: 'Python' }, { model: 'test/model', maxAttempts: 3 }),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 401,
      attempts: 1,
      usage: { promptTokens: 15, completionTokens: 0, totalTokens: 15 },
    });
  });

  it('падает после исчерпания попыток и сохраняет ошибки', async () => {
    const chat = vi.fn<ChatFn>(async () => ({ content: 'не JSON' }));

    await expect(
      generateSkeleton(chat, { topic: 'Python' }, { model: 'test/model', maxAttempts: 2 }),
    ).rejects.toMatchObject({
      name: 'AiGenerationError',
      issues: expect.any(Array),
    });

    expect(chat).toHaveBeenCalledTimes(2);
  });

  it('снижает температуру на повторной попытке', async () => {
    const temperatures: (number | undefined)[] = [];
    let calls = 0;

    const chat: ChatFn = async (options) => {
      temperatures.push(options.temperature);
      calls += 1;
      return { content: calls === 1 ? 'не JSON' : JSON.stringify(demoBlueprint) };
    };

    await generateSkeleton(chat, { topic: 'Python' }, { model: 'test/model' });

    expect(temperatures).toEqual([0.4, 0.2]);
  });
});

describe('repairCourse', () => {
  it('передаёт исходный курс и замечания, суммируя токены повторов', async () => {
    const calls: ChatMessage[][] = [];
    let responseIndex = 0;
    const chat: ChatFn = async (options) => {
      calls.push(options.messages);
      responseIndex += 1;
      return {
        content:
          responseIndex === 1
            ? JSON.stringify({ schema: 'course-blueprint/v1', title: 'Пусто', modules: [] })
            : JSON.stringify(demoBlueprint),
        usage:
          responseIndex === 1
            ? { promptTokens: 10, completionTokens: 2, totalTokens: 12 }
            : { promptTokens: 20, completionTokens: 3, totalTokens: 23 },
      };
    };

    const result = await repairCourse(
      chat,
      demoBlueprint,
      [{ path: 'modules[0]', message: 'Добавь практику.' }],
      { model: 'test/model' },
    );

    expect(result.blueprint.title).toBe(demoBlueprint.title);
    expect(result.attempts).toBe(2);
    expect(result.usage).toEqual({
      promptTokens: 30,
      completionTokens: 5,
      totalTokens: 35,
    });
    expect(calls[0][1].content).toContain('Добавь практику.');
    expect(calls[0][1].content).toContain(JSON.stringify(demoBlueprint, null, 2));
    expect(calls[1].some((message) => message.content.includes('modules'))).toBe(true);
  });

  it('сохраняет потраченный usage в ошибке после неудачных попыток', async () => {
    const chat = vi.fn<ChatFn>(async () => ({
      content: 'не JSON',
      usage: { promptTokens: 10, completionTokens: 2, totalTokens: 12, cost: 0.001 },
    }));

    await expect(
      generateSkeleton(chat, { topic: 'Python' }, { model: 'test/model', maxAttempts: 2 }),
    ).rejects.toMatchObject({
      name: 'AiGenerationError',
      attempts: 2,
      usage: {
        promptTokens: 20,
        completionTokens: 4,
        totalTokens: 24,
        cost: 0.002,
      },
    });
  });

  it('сохраняет usage и число попыток, если после невалидного ответа упал API', async () => {
    let calls = 0;
    const chat: ChatFn = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          content: 'не JSON',
          usage: { promptTokens: 10, completionTokens: 2, totalTokens: 12, cost: 0.001 },
        };
      }
      throw new AiApiError(401, 'Ключ не принят.');
    };

    await expect(
      generateSkeleton(chat, { topic: 'Python' }, { model: 'test/model', maxAttempts: 3 }),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 401,
      attempts: 2,
      usage: { promptTokens: 10, completionTokens: 2, totalTokens: 12, cost: 0.001 },
    });
  });
});

describe('repairCourseStructure', () => {
  it('отправляет структуру без материалов и сохраняет готовые уроки', async () => {
    const original = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    original.modules[0].lessons[1].title = original.modules[0].lessons[0].title;
    const originalContent = original.modules[0].lessons[1].content;
    const originalResources = original.modules[0].lessons[1].resources;
    const candidate = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    candidate.modules[0].lessons[1].content = 'Модель попыталась переписать материал.';

    const calls: ChatMessage[][] = [];
    const chat: ChatFn = async (options) => {
      calls.push(options.messages);
      return { content: JSON.stringify(candidate), usage: { totalTokens: 10 } };
    };

    const result = await repairCourseStructure(
      chat,
      original,
      [{ path: 'modules[0].lessons[1]', message: 'Урок повторяет название другого урока.' }],
      { model: 'test/model' },
    );

    expect(calls[0][1].content).toContain('повторяет название');
    expect(calls[0][1].content).not.toContain(originalContent);
    expect(calls[0][1].content).toContain('"content": ""');
    expect(result.blueprint.modules[0].lessons[1].content).toBe(originalContent);
    expect(result.blueprint.modules[0].lessons[1].resources).toEqual(originalResources);
    expect(result.blueprint.modules[0].lessons[0].content).toBe(
      original.modules[0].lessons[0].content,
    );
  });

  it('даёт новому уроку пустой материал, даже если модель его придумала', () => {
    const candidate = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    candidate.modules[0].lessons.push({
      title: 'Практика после модуля',
      type: 'exercise',
      estimated_minutes: 20,
      content: 'Придуманный моделью текст.',
      resources: [],
    });

    const merged = mergeStructureRepair(demoBlueprint, candidate);

    expect(merged.droppedMaterials).toEqual([]);
    const added = merged.blueprint.modules[0].lessons.at(-1);
    expect(added?.title).toBe('Практика после модуля');
    expect(added?.content).toBe('');
    expect(added?.resources).toEqual([]);
  });

  it('не теряет материалы при перестановке и переименовании урока', () => {
    const original = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    const candidate = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    const lessons = candidate.modules[0].lessons;
    candidate.modules[0].lessons = [
      lessons[1],
      { ...lessons[0], title: 'Переименованный первый урок' },
      ...lessons.slice(2),
    ];

    const merged = mergeStructureRepair(original, candidate);

    expect(merged.droppedMaterials).toEqual([]);
    expect(merged.blueprint.modules[0].lessons).toHaveLength(
      original.modules[0].lessons.length,
    );
    expect(merged.blueprint.modules[0].lessons[1].title).toBe('Переименованный первый урок');
    expect(merged.blueprint.modules[0].lessons[1].content).toBe(
      original.modules[0].lessons[0].content,
    );
    expect(merged.blueprint.modules[0].lessons[1].resources).toEqual(
      original.modules[0].lessons[0].resources,
    );
  });

  it('защищает от потери урок с тестом и ссылками, даже если текст ещё пустой', () => {
    const original = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    const lesson = original.modules[0].lessons[0];
    lesson.content = '';
    const candidate = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    candidate.modules[0].lessons.shift();

    const merged = mergeStructureRepair(original, candidate);

    expect(lesson.resources.length + (lesson.quiz ? 1 : 0)).toBeGreaterThan(0);
    expect(merged.droppedMaterials).toContain(lesson.title);
  });

  it('просит повторить ответ, если модель потеряла урок с материалом', async () => {
    const broken = JSON.parse(JSON.stringify(demoBlueprint)) as typeof demoBlueprint;
    broken.modules[0].lessons.splice(1, 1);
    let calls = 0;
    const chat: ChatFn = async () => {
      calls += 1;
      return { content: JSON.stringify(calls === 1 ? broken : demoBlueprint) };
    };

    const result = await repairCourseStructure(
      chat,
      demoBlueprint,
      [{ path: 'modules', message: 'Добавь практику.' }],
      { model: 'test/model' },
    );

    expect(calls).toBe(2);
    expect(result.blueprint.modules[0].lessons).toHaveLength(
      demoBlueprint.modules[0].lessons.length,
    );
  });
});

describe('sumUsage', () => {
  it('складывает токены и стоимость, не выдумывая отсутствующие поля', () => {
    expect(
      sumUsage(
        { promptTokens: 10, completionTokens: 5, totalTokens: 15, cost: 0.001 },
        { promptTokens: 20, completionTokens: 7, totalTokens: 27, cost: 0.002 },
      ),
    ).toEqual({ promptTokens: 30, completionTokens: 12, totalTokens: 42, cost: 0.003 });

    expect(sumUsage({ totalTokens: 10 }, { cost: 0.01 })).toBeUndefined();
    expect(sumUsage(undefined, { totalTokens: 7 })).toEqual({ totalTokens: 7 });
    expect(sumUsage({ promptTokens: 5 }, undefined)).toEqual({ promptTokens: 5 });
    expect(sumUsage({ promptTokens: 5, cost: 0.01 }, { promptTokens: 3 })).toEqual({
      promptTokens: 8,
    });
  });
});

describe('generateLesson', () => {
  it('разбирает JSON урока и возвращает патч', async () => {
    const result = await generateLesson(
      chatWith([
        JSON.stringify({
          title: 'Переменные',
          type: 'reading',
          estimated_minutes: 20,
          content: '## Переменные\n\nЭто достаточно длинный материал для урока.',
        }),
      ]),
      demoBlueprint,
      0,
      0,
      { model: 'test/model' },
    );

    expect(result.attempts).toBe(1);
    expect(result.patch.content).toContain('Переменные');
  });

  it('исправляет ошибки в ответе модели', async () => {
    const result = await generateLesson(
      chatWith([
        '{ сломанный JSON',
        JSON.stringify({ content: '## Готовый урок\n\nТекст урока.' }),
      ]),
      demoBlueprint,
      0,
      0,
      { model: 'test/model' },
    );

    expect(result.attempts).toBe(2);
    expect(result.patch.content).toContain('Готовый урок');
  });

  it('не принимает пустой материал и просит повторить', async () => {
    const result = await generateLesson(
      chatWith([
        JSON.stringify({ content: '' }),
        JSON.stringify({ content: '## Нормальный урок\n\nТекст урока.' }),
      ]),
      demoBlueprint,
      0,
      0,
      { model: 'test/model' },
    );

    expect(result.attempts).toBe(2);
    expect(result.patch.content).toContain('Нормальный урок');
  });

  it('требует объект quiz для урока-теста', async () => {
    const chat = vi.fn<ChatFn>(async () => ({
      content: JSON.stringify({ content: '## Коротко\n\nВступление.' }),
    }));

    await expect(
      generateLesson(chat, demoBlueprint, 1, 3, { model: 'test/model', maxAttempts: 2 }),
    ).rejects.toMatchObject({
      name: 'AiGenerationError',
      issues: [expect.objectContaining({ path: 'quiz' })],
    });

    expect(chat).toHaveBeenCalledTimes(2);
  });

  it('исправляет quiz с недостаточным числом вопросов', async () => {
    const validQuestion = (n: number) => ({
      prompt: `Вопрос ${n}?`, options: ['A', 'B', 'C'], correct: 0, explanation: 'Потому что A верен.',
    });
    const chat = chatWith([
      JSON.stringify({ content: '## Тест', quiz: { questions: [validQuestion(1)] } }),
      JSON.stringify({ content: '## Тест', quiz: { questions: [1, 2, 3].map(validQuestion) } }),
    ]);

    const result = await generateLesson(chat, demoBlueprint, 1, 3, { model: 'test/model' });
    expect(result.attempts).toBe(2);
    expect(result.patch.quiz?.questions).toHaveLength(3);
  });

  it('исправляет quiz без объяснения правильного ответа', async () => {
    const questions = [1, 2, 3].map((n) => ({
      prompt: `Вопрос ${n}?`, options: ['A', 'B', 'C'], correct: 0, explanation: 'Объяснение ответа.',
    }));
    const chat = chatWith([
      JSON.stringify({ content: '## Тест', quiz: { questions: questions.map((q, i) => i ? q : { ...q, explanation: undefined }) } }),
      JSON.stringify({ content: '## Тест', quiz: { questions } }),
    ]);

    const result = await generateLesson(chat, demoBlueprint, 1, 3, { model: 'test/model' });
    expect(result.attempts).toBe(2);
    expect(result.patch.quiz?.questions.every((q) => q.explanation)).toBe(true);
  });
});

describe('blueprint helpers', () => {
  it('применяет патч только к нужному уроку', () => {
    const next = applyLessonPatchToBlueprint(demoBlueprint, 0, 0, {
      content: 'Новый материал',
      resources: [{ title: 'Документация', url: 'https://example.com' }],
    });

    expect(next.modules[0].lessons[0].content).toBe('Новый материал');
    expect(next.modules[0].lessons[0].resources).toHaveLength(1);
    expect(next.modules[0].lessons[1]).toEqual(demoBlueprint.modules[0].lessons[1]);
    expect(next.modules[1]).toEqual(demoBlueprint.modules[1]);
  });

  it('разворачивает уроки с их индексами', () => {
    const lessons = flattenBlueprintLessons(demoBlueprint);

    expect(lessons.length).toBe(
      demoBlueprint.modules.reduce((sum, module) => sum + module.lessons.length, 0),
    );
    expect(lessons[0]).toMatchObject({ moduleIndex: 0, lessonIndex: 0 });
  });

  it('AiGenerationError хранит ошибки и сырой ответ', () => {
    const error = new AiGenerationError('fail', [{ path: 'modules', message: 'bad' }], 'raw');

    expect(error.issues).toHaveLength(1);
    expect(error.raw).toBe('raw');
  });

  it('retryReason объясняет, почему запрос повторяется', () => {
    expect(retryReason(new AiApiError(429, 'rate limit'))).toContain('ограничил');
    expect(retryReason(new AiApiError(200, 'empty'))).toContain('пустой');
    expect(retryReason(new AiApiError(503, 'down'))).toContain('ошибкой');
  });
});
