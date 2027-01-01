import { describe, expect, it } from 'vitest';
import { AiApiError } from './aiApi';
import {
  buildAssistantMessages,
  classifyAssistantError,
  describeSentContext,
  MAX_LESSON_CHARS,
  quotePreview,
  type AssistantContext,
} from './assistant';

const context: AssistantContext = {
  courseTitle: 'Python за 4 недели',
  lessonTitle: 'Циклы for и while',
  lessonType: 'Чтение',
  lessonContent: 'Цикл for перебирает последовательность.',
};

describe('buildAssistantMessages', () => {
  it('отправляет текущий урок и не добавляет заметки по умолчанию', () => {
    const messages = buildAssistantMessages('explain', context);
    const user = messages.find((m) => m.role === 'user')?.content ?? '';
    expect(user).toContain('Циклы for и while');
    expect(user).toContain('Цикл for перебирает');
    expect(user).not.toContain('Заметки ученика');
  });

  it('передаёт заметки только если их передали явно', () => {
    const messages = buildAssistantMessages('explain', { ...context, notes: 'мой конспект' });
    expect(messages.find((m) => m.role === 'user')?.content).toContain('мой конспект');
  });

  it('в режиме подсказки запрещает полное решение', () => {
    const system = buildAssistantMessages('hint', context)[0].content;
    expect(system).toContain('Не выдавай полное решение');
  });

  it('в режиме проверки задаёт один вопрос за раз', () => {
    const system = buildAssistantMessages('quiz', context)[0].content;
    expect(system).toContain('ровно один вопрос');
  });

  it('включает выделенный фрагмент, если он есть', () => {
    const messages = buildAssistantMessages('explain', { ...context, selectedText: 'range(3)' });
    expect(messages.find((m) => m.role === 'user')?.content).toContain('range(3)');
  });

  it('обрезает слишком длинный материал урока', () => {
    const long = { ...context, lessonContent: 'а'.repeat(MAX_LESSON_CHARS + 500) };
    const user = buildAssistantMessages('explain', long).find((m) => m.role === 'user')?.content ?? '';
    expect(user.length).toBeLessThan(MAX_LESSON_CHARS + 1000);
  });

  it('в режиме исправления передаёт полный урок, замечания и требует JSON', () => {
    const messages = buildAssistantMessages(
      'fix_lesson',
      {
        ...context,
        lessonType: 'Чтение',
        lessonTypeCode: 'reading',
        lessonEstimatedMinutes: 30,
        lessonResources: [{ title: 'Документация', url: 'https://docs.python.org/3/' }],
        lessonSkills: ['Писать цикл'],
        qualityNotes: ['В уроке осталась заглушка TODO.'],
      },
      'исправь пример с range',
    );
    const system = messages[0].content;
    const user = messages[1].content;

    expect(system).toContain('Верни ТОЛЬКО валидный JSON одного урока');
    expect(user).toContain('Текущий урок (JSON)');
    expect(user).toContain('"type": "reading"');
    expect(user).toContain('"estimated_minutes": 30');
    expect(user).toContain('https://docs.python.org/3/');
    expect(user).toContain('В уроке осталась заглушка TODO.');
    expect(user).toContain('Пожелание пользователя: исправь пример с range');
  });
});

describe('describeSentContext', () => {
  it('показывает только то, что реально уйдёт модели', () => {
    expect(describeSentContext({ hasSelection: false, includeNotes: false })).toEqual(['текущий урок']);
    expect(describeSentContext({ hasSelection: true, includeNotes: true })).toEqual([
      'текущий урок',
      'выделенный фрагмент',
      'ваши заметки',
    ]);
  });
});

describe('classifyAssistantError', () => {
  it('офлайн объясняет, что курс и заметки доступны', () => {
    expect(classifyAssistantError(new Error('x'), false)).toContain('Курс и заметки по-прежнему доступны');
  });

  it('неверный ключ и лимит показывают понятные причины', () => {
    expect(classifyAssistantError(new AiApiError(401, 'x'), true)).toContain('Проверьте API key');
    expect(classifyAssistantError(new AiApiError(429, 'x'), true)).toContain('лимита или баланса');
  });

  it('не показывает технических деталей по умолчанию', () => {
    expect(classifyAssistantError(new Error('TypeError: stack'), true)).toBe(
      'Не удалось получить корректный ответ. Попробуйте ещё раз или сократите контекст.',
    );
  });
});

describe('quotePreview', () => {
  it('схлопывает пробелы и переносы в одну строку', () => {
    expect(quotePreview('  Привет,\n\n  мир  ')).toBe('Привет, мир');
  });

  it('короткий текст оставляет как есть', () => {
    expect(quotePreview('Цикл for')).toBe('Цикл for');
  });

  it('обрезает длинный текст и ставит многоточие', () => {
    expect(quotePreview('а'.repeat(200), 20)).toBe(`${'а'.repeat(20)}…`);
  });
});
