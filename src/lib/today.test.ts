import { describe, expect, it } from 'vitest';
import type { Course, CourseProgress } from '../types';
import { buildUpcomingGroups, getTodayOverview } from './today';
import { shiftQueueWeek } from './scheduleShift';
import { scheduleKey } from './schedule';

const NOW = new Date(2026, 11, 21, 12, 0, 0); // понедельник, 21 декабря 2026

function makeCourse(id = 'course-1', lessonCount = 4, minutes = 30): Course {
  return {
    schema: 'course-blueprint/v1',
    id,
    title: `Курс ${id}`,
    createdAt: 1,
    source: 'import',
    modules: [
      {
        title: 'Модуль 1',
        lessons: Array.from({ length: lessonCount }, (_, index) => ({
          title: `Урок ${index + 1}`,
          type: 'reading' as const,
          estimated_minutes: minutes,
          content: 'Текст',
          resources: [],
        })),
      },
    ],
  };
}

function progress(done: Record<string, true> = {}): Record<string, CourseProgress> {
  return { 'course-1': { done, notes: {} } };
}

describe('today', () => {
  it('показывает уроки на сегодня, ближайший урок и длительность сессии', () => {
    const course = makeCourse();
    const overview = getTodayOverview([course], progress(), {}, NOW);
    expect(overview.dateIso).toBe('2026-12-21');
    expect(overview.lessons).toHaveLength(1);
    expect(overview.minutes).toBe(30);
    expect(overview.next?.lesson.lesson.title).toBe('Урок 1');
    expect(overview.hasSchedule).toBe(false);
    expect(overview.allDone).toBe(false);
  });

  it('различает все курсы завершены и расписание ещё не создано', () => {
    const course = makeCourse('course-1', 1, 20);
    const done = progress({ '0.0': true });
    const overview = getTodayOverview([course], done, {}, NOW);
    expect(overview.allDone).toBe(true);
    expect(overview.next).toBeNull();
    expect(overview.hasSchedule).toBe(false);

    const withSchedule = getTodayOverview(
      [course],
      done,
      { [scheduleKey('course-1', '0.0')]: '2026-12-21' },
      NOW,
    );
    expect(withSchedule.hasSchedule).toBe(true);
  });

  it('группирует мобильный список на сегодня, завтра и позже', () => {
    const course = makeCourse('course-1', 3, 45);
    const groups = buildUpcomingGroups([course], progress(), {}, NOW, 7);
    expect(groups.map((group) => group.key)).toEqual(['today', 'tomorrow', 'later']);
    expect(groups[0].days[0].iso).toBe('2026-12-21');
    expect(groups[1].days[0].iso).toBe('2026-12-22');
    expect(groups[2].days[0].iso).toBe('2026-12-23');
  });
});

describe('scheduleShift', () => {
  it('переносит всю будущую очередь на неделю и не трогает завершённые', () => {
    const course = makeCourse('course-1', 3, 45);
    const schedule = { [scheduleKey('course-1', '0.0')]: '2026-12-21' };
    const shifted = shiftQueueWeek([course], progress(), schedule, NOW);
    expect(shifted['course-1::0.0']).toBe('2026-12-28');
    expect(shifted['course-1::0.1']).toBe('2026-12-29');
    expect(shifted['course-1::0.2']).toBe('2026-12-30');
  });
});
