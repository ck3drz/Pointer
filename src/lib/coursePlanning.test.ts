import { describe, expect, it } from 'vitest';
import type { Course } from '../types';
import { planCourse, defaultDeadline, durationDaysBetween, hasAnySchedule, hasCourseSchedule } from './coursePlanning';

function makeCourse(lessonMinutes: number[], id = 'course-1'): Course {
  return {
    schema: 'course-blueprint/v1',
    id,
    title: 'Курс',
    createdAt: 1,
    source: 'import',
    modules: [
      {
        title: 'Модуль 1',
        lessons: lessonMinutes.map((minutes, index) => ({
          title: `Урок ${index + 1}`,
          type: 'reading',
          estimated_minutes: minutes,
          content: 'Текст',
          resources: [],
        })),
      },
    ],
  };
}

describe('coursePlanning', () => {
  it('раскладывает уроки по нагрузке 15/30/45/60 минут в день', () => {
    const course = makeCourse([10, 10, 10, 20, 10]);
    const load15 = planCourse(course, { start: '2026-12-21', load: 15, durationDays: 28 });
    expect(load15.lessonCount).toBe(5);
    expect(load15.term).toEqual({ start: '2026-12-21', deadline: '2027-01-17' });
    expect(load15.schedule['course-1::0.0']).toBe('2026-12-21');
    expect(load15.schedule['course-1::0.1']).toBe('2026-12-22');
    expect(load15.schedule['course-1::0.2']).toBe('2026-12-23');
    expect(load15.schedule['course-1::0.3']).toBe('2026-12-24');
    expect(load15.schedule['course-1::0.4']).toBe('2026-12-25');

    const load60 = planCourse(course, { start: '2026-12-21', load: 60, durationDays: 28 });
    expect(new Set(Object.values(load60.schedule))).toEqual(new Set(['2026-12-21']));
  });

  it('уважает явный срок и продолжительность', () => {
    expect(defaultDeadline('2026-12-21', 14)).toBe('2027-01-03');
    expect(durationDaysBetween('2026-12-21', '2027-01-17')).toBe(28);
    const plan = planCourse(makeCourse([30]), {
      start: '2026-12-21',
      load: 30,
      deadline: '2026-12-31',
    });
    expect(plan.term).toEqual({ start: '2026-12-21', deadline: '2026-12-31' });
  });

  it('не планирует уже пройденные уроки и понимает наличие расписания', () => {
    const course = makeCourse([30, 30]);
    const plan = planCourse(
      course,
      { start: '2026-12-21', load: 30 },
      { done: { '0.0': true }, notes: {} },
    );
    expect(Object.keys(plan.schedule)).toEqual(['course-1::0.1']);
    expect(hasCourseSchedule('course-1', plan.schedule)).toBe(true);
    expect(hasAnySchedule([course], {}, {})).toBe(false);
    expect(hasAnySchedule([course], { 'course-1': { done: {}, notes: {}, term: plan.term } }, {})).toBe(true);
  });
});
