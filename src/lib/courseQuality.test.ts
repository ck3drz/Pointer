import { describe, expect, it } from 'vitest';
import { demoBlueprint } from '../data/demo';
import type { CourseBlueprint, Lesson, Quiz } from '../types';
import { analyzeCourse, lessonQualityNotes, proseLength } from './courseQuality';

const longText = 'Подробное объяснение с примером и разбором типичной ошибки. '.repeat(12);

function makeLesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    title: 'Разбор переменных',
    type: 'reading',
    estimated_minutes: 30,
    content: `## Что такое переменная\n\n${longText}`,
    resources: [],
    ...overrides,
  };
}

function makeCourse(lessons: Lesson[]): CourseBlueprint {
  return {
    schema: 'course-blueprint/v1',
    title: 'Курс',
    modules: [{ title: 'Модуль', lessons }],
  };
}

function makeQuiz(overrides: Partial<Quiz> = {}): Quiz {
  return {
    pass_score: 80,
    questions: [
      {
        prompt: 'Что делает return?',
        options: ['Печатает', 'Возвращает результат', 'Создаёт файл'],
        correct: 1,
        explanation: 'return передаёт значение вызывающему коду.',
      },
      {
        prompt: 'Что делает range(3)?',
        options: ['Три числа', 'Пустой список', 'Ошибку'],
        correct: 0,
        explanation: 'range(3) даёт 0, 1 и 2.',
      },
      {
        prompt: 'Что такое список?',
        options: ['Набор значений', 'Функция', 'Цикл'],
        correct: 0,
        explanation: 'Список хранит последовательность значений.',
      },
    ],
    ...overrides,
  };
}

function messages(lesson: Lesson): string {
  return lessonQualityNotes(lesson)
    .map((note) => note.message)
    .join(' ');
}

describe('analyzeCourse', () => {
  it('не находит замечаний в демо-курсе', () => {
    expect(analyzeCourse(demoBlueprint)).toEqual([]);
  });

  it('замечает повтор названия урока', () => {
    const notes = analyzeCourse(
      makeCourse([
        makeLesson({ title: 'Введение' }),
        makeLesson({ title: 'Введение', content: `## Другое\n\n${longText}` }),
      ]),
    );

    expect(notes.map((note) => note.message).join(' ')).toMatch(/повторяет название/);
  });

  it('замечает дословно повторённый материал', () => {
    const notes = analyzeCourse(
      makeCourse([
        makeLesson({ title: 'Первый' }),
        makeLesson({ title: 'Второй' }),
      ]),
    );

    expect(notes.map((note) => note.message).join(' ')).toMatch(/дословно повторяет/);
  });

  it('просит добавить практику в длинный курс без упражнений', () => {
    const lessons = Array.from({ length: 6 }, (_, index) =>
      makeLesson({ title: `Урок ${index}`, content: `## Тема ${index}\n\n${longText}` }),
    );

    const notes = analyzeCourse(makeCourse(lessons));

    expect(notes.map((note) => note.message).join(' ')).toMatch(/нет ни упражнений, ни проектов/);
  });

  it('просит добавить проверочный урок в длинный курс', () => {
    const lessons = Array.from({ length: 8 }, (_, index) =>
      makeLesson({ title: `Урок ${index}`, content: `## Тема ${index}\n\n${longText}` }),
    );

    const notes = analyzeCourse(makeCourse(lessons));

    expect(notes.map((note) => note.message).join(' ')).toMatch(/нет проверочных уроков/);
  });
});

describe('lessonQualityNotes', () => {
  it('не считает TODO в блоке кода заглушкой урока', () => {
    const text = messages(
      makeLesson({
        content: `## Пример\n\nПример комментария в коде:\n\n\`\`\`python\n# TODO: добавить проверку\nprint(1)\n\`\`\`\n\n${longText}`,
      }),
    );

    expect(text).not.toMatch(/заглушка/);
  });

  it('не считает пример в inline-коде заглушкой урока', () => {
    const text = messages(
      makeLesson({
        content: `## Пример\n\nСлово \`TODO\` часто встречается в комментариях.\n\n${longText}`,
      }),
    );

    expect(text).not.toMatch(/заглушка/);
  });

  it('не придирается к обычной ссылке на документацию', () => {
    const notes = lessonQualityNotes(
      makeLesson({
        resources: [{ title: 'Документация', url: 'https://docs.python.org/3/library/' }],
      }),
    );

    expect(notes).toEqual([]);
  });

  it('помечает замечания к структуре отдельно от материалов', () => {
    const notes = analyzeCourse(
      makeCourse([
        makeLesson({ title: 'Введение' }),
        makeLesson({ title: 'Введение', content: `## Другое\n\n${longText}` }),
      ]),
    );

    const duplicate = notes.find((note) => note.message.includes('повторяет название'));
    expect(duplicate?.scope).toBe('structure');
  });

  it('находит заглушку в тексте', () => {
    expect(messages(makeLesson({ content: `## План\n\n${longText}\n\nTODO: дописать` }))).toMatch(
      /осталась заглушка/,
    );
  });

  it('просит не начинать материал с заголовка первого уровня', () => {
    expect(messages(makeLesson({ content: `# Переменные\n\n${longText}` }))).toMatch(
      /заголовок первого уровня/,
    );
  });

  it('не путает комментарий в блоке кода с заголовком', () => {
    const text = messages(
      makeLesson({ content: '## Пример\n\n```python\n# вывести число\nprint(1)\n```' }),
    );

    expect(text).not.toMatch(/заголовок первого уровня/);
  });

  it('замечает незакрытый блок кода', () => {
    expect(messages(makeLesson({ content: `## Пример\n\n\`\`\`python\nprint(1)\n` }))).toMatch(
      /не закрыт блок кода/,
    );
  });

  it('замечает мало текста для долгого урока', () => {
    expect(
      messages(makeLesson({ estimated_minutes: 60, content: '## Итог\n\nКоротко.' })),
    ).toMatch(/почти нет текста/);
  });

  it('не придирается к короткому тесту по объёму текста', () => {
    const notes = lessonQualityNotes(
      makeLesson({
        type: 'quiz',
        estimated_minutes: 15,
        content: 'Проверка перед практикой.',
        quiz: makeQuiz(),
      }),
    );

    expect(notes).toEqual([]);
  });

  it('замечает ссылку-заглушку', () => {
    expect(
      messages(
        makeLesson({ resources: [{ title: 'Документация', url: 'https://example.com/docs' }] }),
      ),
    ).toMatch(/ведёт на заглушку/);
  });

  it('замечает многоточие в адресе ссылки', () => {
    expect(
      messages(
        makeLesson({
          resources: [{ title: 'Документация', url: 'https://docs.python.org/3/...' }],
        }),
      ),
    ).toMatch(/многоточие/);
  });

  it('проверяет тест: мало вопросов, повторы, объяснения и позицию ответа', () => {
    const quiz: Quiz = {
      pass_score: 80,
      questions: [
        {
          prompt: 'Первый?',
          options: ['Да', 'Да', 'Нет'],
          correct: 0,
          explanation: 'Коротко.',
        },
        { prompt: 'Второй?', options: ['А', 'Б', 'В'], correct: 0 },
        { prompt: 'Третий?', options: ['А', 'Б'], correct: 0, explanation: 'Потому что так.' },
        { prompt: 'Четвёртый?', options: ['А', 'Б', 'В'], correct: 0, explanation: 'Ответ.' },
      ],
    };

    const text = messages(makeLesson({ type: 'quiz', content: 'Вступление.', quiz }));

    expect(text).toMatch(/повторяются варианты/);
    expect(text).toMatch(/нет объяснения/);
    expect(text).toMatch(/меньше трёх вариантов/);
    expect(text).toMatch(/всегда на позиции 1/);
  });

  it('молчит про пустой материал: его собирают отдельно', () => {
    expect(lessonQualityNotes(makeLesson({ content: '' }))).toEqual([]);
  });
});

describe('proseLength', () => {
  it('не считает разметку, ссылки и код текстом', () => {
    const content = '## Заголовок\n\n```python\nprint(1)\n```\n\n[Документация](https://x.test)';
    expect(proseLength(content)).toBeLessThanOrEqual('Заголовок Документация'.length + 1);
  });
});
