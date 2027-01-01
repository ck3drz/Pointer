import { describe, expect, it } from 'vitest';
import type { Lesson } from '../types';
import {
  applyLessonPatchToLesson,
  describeLessonChanges,
  parseLessonFixResponse,
  sanitizeLessonFixProposal,
} from './lessonFix';

const lesson: Lesson = {
  title: 'Циклы в Python',
  type: 'reading',
  estimated_minutes: 30,
  content: '## Циклы\n\nTODO: дописать пример.',
  resources: [{ title: 'Заглушка', url: 'https://example.com/lesson' }],
  skills: ['Писать цикл for'],
};

describe('lessonFix', () => {
  it('разбирает исправленный JSON урока и показывает изменения и оставшиеся замечания', () => {
    const content = '## Циклы\n\nЦикл for перебирает элементы и повторяет действие.';
    const raw = JSON.stringify({
      title: lesson.title,
      type: lesson.type,
      estimated_minutes: lesson.estimated_minutes,
      content,
      resources: [{ title: 'Документация Python', url: 'https://docs.python.org/3/tutorial/controlflow.html' }],
      skills: ['Писать цикл for'],
    });

    const result = parseLessonFixResponse(raw, lesson);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.proposal.patch.content).toBe(content);
    expect(result.proposal.changed).toEqual(expect.arrayContaining(['текст урока', 'ссылки']));
    expect(result.proposal.status).toBe('pending');
    expect(result.proposal.warnings).toEqual([]);
  });

  it('отклоняет пустой ответ, невалидный JSON и вариант без изменений', () => {
    expect(parseLessonFixResponse('', lesson).ok).toBe(false);
    expect(parseLessonFixResponse('{"content":"## Текст","quiz":{"questions":[{"prompt":"?","options":["A"],"correct":5}]}}', lesson).ok).toBe(false);
    const unchanged = JSON.stringify({
      title: lesson.title,
      type: lesson.type,
      estimated_minutes: lesson.estimated_minutes,
      content: lesson.content,
      resources: lesson.resources,
      skills: lesson.skills,
    });
    expect(parseLessonFixResponse(unchanged, lesson)).toEqual({
      ok: false,
      message: 'Модель не предложила изменений в уроке.',
    });
  });

  it('применяет патч и восстанавливает проверенное предложение из хранилища', () => {
    const patch = { content: '## Обновлённый текст\n\nБез заглушек.' };
    const next = applyLessonPatchToLesson(lesson, patch);
    expect(next.content).toBe(patch.content);
    expect(next.resources).toEqual(lesson.resources);
    expect(describeLessonChanges(lesson, patch)).toEqual(['текст урока']);

    const proposal = {
      patch,
      changed: ['текст урока'],
      warnings: ['Осталось замечание'],
      status: 'pending',
    };
    expect(sanitizeLessonFixProposal(proposal)).toEqual(proposal);
    expect(sanitizeLessonFixProposal({ ...proposal, status: 'unknown' })).toBeUndefined();
    expect(sanitizeLessonFixProposal({ ...proposal, patch: { content: '' } })).toBeUndefined();
  });
});
