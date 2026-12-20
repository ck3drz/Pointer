import { describe, expect, it } from 'vitest';
import {
  buildCourseRepairPrompt,
  buildFullCoursePrompt,
  buildSkeletonPrompt,
  buildStructureRepairPrompt,
  estimateCourseVolume,
  PROMPT_TEXT,
} from './prompt';
import { demoBlueprint } from '../data/demo';

describe('estimateCourseVolume', () => {
  it('считает недели и часы из диапазона', () => {
    expect(estimateCourseVolume('4 недели', '2–3 часа')).toEqual({
      weeks: 4,
      hours: 10,
      lessons: 15,
    });
  });

  it('переводит месяцы в недели', () => {
    const volume = estimateCourseVolume('2 месяца', '5 часов');
    expect(volume.weeks).toBe(8);
    expect(volume.hours).toBe(40);
  });

  it('понимает дни и минуты', () => {
    const volume = estimateCourseVolume('10 дней', '90 минут');
    expect(volume.weeks).toBe(1.4);
    expect(volume.hours).toBe(2.1);
  });

  it('держит границы количества уроков', () => {
    expect(estimateCourseVolume('100 недель', '40 часов').lessons).toBe(30);
    expect(estimateCourseVolume('1 неделя', '1 час').lessons).toBe(4);
  });

  it('не выдумывает объём, если чисел нет', () => {
    expect(estimateCourseVolume('семестр', 'сколько получится')).toEqual({
      weeks: null,
      hours: null,
      lessons: null,
    });
  });

  it('не строит ориентир для курса короче получаса', () => {
    expect(estimateCourseVolume('1 день', '15 минут').hours).toBeNull();
  });
});

describe('buildSkeletonPrompt', () => {
  it('подставляет посчитанный объём', () => {
    const prompt = buildSkeletonPrompt({
      topic: 'Python',
      audience: 'Новичкам',
      duration: '4 недели',
      hoursPerWeek: '2–3 часа',
    });

    expect(prompt).toContain('около 10 ч');
    expect(prompt).toContain('15 уроков');
    expect(prompt).toContain(
      'Кому: Новичкам. Срок: 4 недели. Сколько времени в неделю: 2–3 часа.',
    );
    expect(prompt).not.toContain('ТЕМА КУРСА');
    expect(prompt).not.toContain('АУДИТОРИЯ');
  });

  it('оставляет ручной расчёт, если объём не разобрать', () => {
    const prompt = buildSkeletonPrompt({
      topic: 'Python',
      duration: 'семестр',
      hoursPerWeek: 'сколько получится',
    });

    expect(prompt).toContain('Объём: посчитай его сам');
    expect(prompt).not.toContain('примерно');
  });

  it('добавляет цель обучения, если она указана', () => {
    const prompt = buildSkeletonPrompt({
      topic: 'Python',
      audience: 'Новичкам',
      goal: 'научиться писать скрипты',
      duration: '4 недели',
      hoursPerWeek: '2–3 часа',
    });

    expect(prompt).toContain('Цель обучения: научиться писать скрипты.');
    expect(prompt).toContain(
      'Кому: Новичкам. Срок: 4 недели. Сколько времени в неделю: 2–3 часа.',
    );
  });

  it('требует проект в финале и запрещает повторять названия', () => {
    const prompt = buildSkeletonPrompt({ topic: 'Python' });

    expect(prompt).toContain('небольшой проект');
    expect(prompt).toContain('не повторяй названия уроков');
    expect(prompt).toContain('description формулируй как результат');
  });

  it('передаёт замечания в повторный промпт', () => {
    const prompt = buildSkeletonPrompt(
      { topic: 'Python' },
      [{ path: 'modules', message: 'Добавь практику.' }],
    );

    expect(prompt).toContain('Замечания к предыдущему плану');
    expect(prompt).toContain('modules: Добавь практику.');
  });
});

describe('course prompts', () => {
  it('подставляет описание курса в полный промпт', () => {
    const prompt = buildFullCoursePrompt({
      topic: 'История искусства',
      audience: 'Начинающие',
      duration: '6 недель',
      hoursPerWeek: '3 часа',
    });

    expect(prompt).toContain('«История искусства»');
    expect(prompt).toContain('Кому: Начинающие. Срок: 6 недель. Сколько времени в неделю: 3 часа.');
  });

  it('включает исходный курс и замечания в промпт исправлений', () => {
    const prompt = buildCourseRepairPrompt(demoBlueprint, [
      { path: 'modules[0]', message: 'Добавь практику.' },
    ]);

    expect(prompt).toContain('modules[0]: Добавь практику.');
    expect(prompt).toContain(JSON.stringify(demoBlueprint, null, 2));
    expect(prompt).toContain('course-blueprint/v1');
  });

  it('не отправляет материалы уроков в безопасный промпт исправлений', () => {
    const prompt = buildStructureRepairPrompt(demoBlueprint, [
      { path: 'modules', message: 'Добавь практику.' },
    ]);

    expect(prompt).toContain('Добавь практику.');
    expect(prompt).toContain('"content": ""');
    expect(prompt).toContain('course-blueprint/v1');
    expect(prompt).not.toContain(demoBlueprint.modules[0].lessons[0].content);
  });
});

describe('PROMPT_TEXT', () => {
  it('просит оформлять формулы в LaTeX', () => {
    expect(PROMPT_TEXT).toContain('LaTeX');
    expect(PROMPT_TEXT).toContain('$$...$$');
    expect(PROMPT_TEXT).toContain('\\[...\\]');
    expect(PROMPT_TEXT).toContain('\\(...\\)');
    expect(PROMPT_TEXT).toContain('$...$');
  });
});
