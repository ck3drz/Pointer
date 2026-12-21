import { describe, expect, it } from 'vitest';
import { extractLessonTaskSections } from './lessonContent';

describe('extractLessonTaskSections', () => {
  it('достаёт задание и критерии готовности из Markdown', () => {
    const sections = extractLessonTaskSections(
      [
        'Вступление',
        '## Задание',
        'Соберите отчёт по данным и отправьте файл.',
        '',
        '## Критерии готовности',
        '- Отчёт открывается',
        '- Есть вывод по данным',
        '3. Указаны источники',
        '## Следующий раздел',
        'Не должен попасть в критерии',
      ].join('\n'),
    );
    expect(sections?.task).toContain('Соберите отчёт');
    expect(sections?.criteria).toEqual([
      'Отчёт открывается',
      'Есть вывод по данным',
      'Указаны источники',
    ]);
  });

  it('возвращает null, если блоков нет', () => {
    expect(extractLessonTaskSections('Обычный текст урока')).toBeNull();
    expect(extractLessonTaskSections('')).toBeNull();
  });

  it('поддерживает только критерии', () => {
    const sections = extractLessonTaskSections('### Критерии готовности\n- Готово');
    expect(sections).toEqual({ criteria: ['Готово'] });
  });
});
