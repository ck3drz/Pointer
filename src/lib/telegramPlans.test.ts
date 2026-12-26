import { describe, expect, it } from 'vitest';
import type { CourseBlueprint } from '../types';
import { createCourse, emptyProgress } from './store';
import { buildTelegramDailyPlans, telegramDoneSignature } from './telegramPlans';
import { getTodayOverview } from './today';

const blueprint: CourseBlueprint = {
  schema: 'course-blueprint/v1',
  title: 'Курс по Telegram',
  modules: [
    {
      title: 'Модуль 1',
      lessons: [
        {
          title: 'Первый урок',
          type: 'reading',
          estimated_minutes: 20,
          content: 'Текст',
          resources: [],
          skills: ['Уметь первое'],
        },
        {
          title: 'Второй урок',
          type: 'exercise',
          estimated_minutes: 25,
          content: 'Текст',
          resources: [],
          skills: ['Уметь второе'],
        },
      ],
    },
    {
      title: 'Модуль 2',
      lessons: [
        {
          title: 'Третий урок',
          type: 'project',
          estimated_minutes: 30,
          content: 'Текст',
          resources: [],
          skills: [],
        },
      ],
    },
  ],
};

describe('telegramPlans', () => {
  it('собирает планы по датам из расписания и отмечает выполненные уроки', () => {
    const course = createCourse(blueprint, 'import');
    const progress = { ...emptyProgress(), done: { '0.0': true as const } };
    const state = {
      courses: [course],
      progress: { [course.id]: progress },
      schedule: {
        [`${course.id}::0.0`]: '2026-12-25',
        [`${course.id}::0.1`]: '2026-12-25',
        [`${course.id}::1.0`]: '2026-12-26',
        [`${course.id}::1.1`]: '2027-02-10',
      },
    };

    const plans = buildTelegramDailyPlans(state, new Date(2026, 11, 25, 10, 0, 0));
    expect(plans.map((plan) => plan.date)).toEqual(['2026-12-25', '2026-12-26']);
    expect(plans[0].lessons).toEqual([
      {
        courseId: course.id,
        lessonKey: '0.0',
        courseTitle: 'Курс по Telegram',
        moduleTitle: 'Модуль 1',
        lessonTitle: 'Первый урок',
        minutes: 20,
        skills: ['Уметь первое'],
        done: true,
      },
      {
        courseId: course.id,
        lessonKey: '0.1',
        courseTitle: 'Курс по Telegram',
        moduleTitle: 'Модуль 1',
        lessonTitle: 'Второй урок',
        minutes: 25,
        skills: ['Уметь второе'],
        done: false,
      },
    ]);
    expect(plans[1].lessons).toHaveLength(1);
    expect(plans[1].lessons[0].skills).toEqual([]);
  });

  it('раскладывает уроки без расписания так же, как экран «Сегодня»', () => {
    const course = createCourse(blueprint, 'import');
    const state = {
      courses: [course],
      progress: { [course.id]: emptyProgress() },
      schedule: {},
    };
    const now = new Date(2026, 11, 25, 10, 0, 0);
    const overview = getTodayOverview(state.courses, state.progress, state.schedule, now);
    const plans = buildTelegramDailyPlans(state, now, 2);

    expect(plans.map((plan) => plan.date)).toEqual(['2026-12-25', '2026-12-26']);
    expect(plans[0].lessons.map((lesson) => [lesson.courseId, lesson.lessonKey])).toEqual(
      overview.lessons.map((lesson) => [lesson.courseId, lesson.key]),
    );
    expect(plans[0].lessons.map((lesson) => lesson.lessonKey)).toEqual(['0.0', '0.1']);
    expect(plans[1].lessons.map((lesson) => lesson.lessonKey)).toEqual(['1.0']);
  });

  it('переносит просроченный урок в динамический план и исключает дальнее расписание', () => {
    const course = createCourse(blueprint, 'import');
    const now = new Date(2026, 11, 25, 10, 0, 0);
    const overdue = {
      courses: [course],
      progress: { [course.id]: emptyProgress() },
      schedule: { [`${course.id}::0.0`]: '2026-12-20' },
    };
    expect(buildTelegramDailyPlans(overdue, now, 1)[0].lessons.map((lesson) => lesson.lessonKey)).toEqual([
      '0.0',
      '0.1',
    ]);

    const allFar = {
      courses: [course],
      progress: { [course.id]: emptyProgress() },
      schedule: {
        [`${course.id}::0.0`]: '2027-02-01',
        [`${course.id}::0.1`]: '2027-02-01',
        [`${course.id}::1.0`]: '2027-02-01',
      },
    };
    expect(buildTelegramDailyPlans(allFar, now, 1)).toEqual([]);
  });

  it('переносит динамическое планирование через границу месяца', () => {
    const course = createCourse(blueprint, 'import');
    const now = new Date(2027, 0, 30, 10, 0, 0);
    const plans = buildTelegramDailyPlans(
      {
        courses: [course],
        progress: { [course.id]: emptyProgress() },
        schedule: {},
      },
      now,
      5,
    );
    expect(plans.map((plan) => plan.date)).toEqual(['2027-01-30', '2027-01-31']);
  });

  it('подпись выполнения не зависит от заметок и прокрутки', () => {
    const course = createCourse(blueprint, 'import');
    const base = {
      courses: [course],
      progress: { [course.id]: { ...emptyProgress(), done: { '0.0': true as const } } },
    };
    const withNote = {
      courses: [course],
      progress: {
        [course.id]: {
          ...emptyProgress(),
          done: { '0.0': true as const },
          notes: { '0.0': 'Заметка' },
          readingPositions: { '0.0': 120 },
        },
      },
    };
    expect(telegramDoneSignature(base)).toBe(telegramDoneSignature(withNote));
    expect(
      telegramDoneSignature({
        courses: [course],
        progress: { [course.id]: { ...emptyProgress(), done: { '0.1': true as const } } },
      }),
    ).not.toBe(telegramDoneSignature(base));
  });
});
