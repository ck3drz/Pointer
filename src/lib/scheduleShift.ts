import type { Course, CourseProgress, Schedule } from '../types';
import { addDays, dateKey, startOfLocalDay } from './dates';
import { buildMonthPlan } from './monthPlan';
import { scheduleKey } from './schedule';

/**
 * Переносит всю будущую очередь уроков на неделю вперёд, сохраняя формат ключей
 * `<courseId>::<moduleIndex>.<lessonIndex>`. Прошлые уроки и выполненные отметки не трогает.
 */
export function shiftQueueWeek(
  courses: Course[],
  progress: Record<string, CourseProgress>,
  schedule: Schedule,
  now: Date = new Date(),
  courseId?: string,
): Schedule {
  const filtered = courseId ? courses.filter((course) => course.id === courseId) : courses;
  const today = startOfLocalDay(now);
  const result: Schedule = { ...schedule };
  const seen = new Set<string>();

  let cursor = new Date(today.getFullYear(), today.getMonth(), 1);
  for (let index = 0; index < 14; index += 1) {
    const plan = buildMonthPlan(filtered, progress, schedule, now, cursor);
    for (const day of plan.days) {
      if (!day.inMonth || day.date < today) continue;
      for (const item of day.lessons) {
        if (item.done) continue;
        if (courseId && item.courseId !== courseId) continue;
        const key = scheduleKey(item.courseId, item.key);
        if (seen.has(key)) continue;
        seen.add(key);
        result[key] = dateKey(addDays(day.date, 7));
      }
    }
    const nextMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const anyFuture = filtered.some((course) => {
      const flat = course.modules.flatMap((module, mi) =>
        module.lessons.map((_, li) => `${mi}.${li}`),
      );
      return flat.some((key) => progress[course.id]?.done[key] !== true);
    });
    if (!anyFuture) break;
    cursor = nextMonth;
  }

  return result;
}
