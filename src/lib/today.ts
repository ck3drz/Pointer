import type { Course, CourseProgress, Schedule } from '../types';
import { addDays, dateKey, startOfLocalDay } from './dates';
import { buildMonthPlan, type PlanDay, type PlanLesson } from './monthPlan';
import { flattenCourse, isDone, nextLesson, type FlatLesson } from './plan';

export interface TodayOverview {
  dateIso: string;
  day: PlanDay | null;
  lessons: PlanLesson[];
  minutes: number;
  remainingMinutes: number;
  next: { course: Course; lesson: FlatLesson } | null;
  allDone: boolean;
  hasSchedule: boolean;
}

export interface UpcomingGroup {
  key: 'today' | 'tomorrow' | 'later';
  title: string;
  days: PlanDay[];
}

export function hasAnyCourseSchedule(
  courses: Course[],
  progress: Record<string, CourseProgress>,
  schedule: Schedule,
): boolean {
  if (Object.keys(schedule).length > 0) return true;
  return courses.some((course) => Boolean(progress[course.id]?.term));
}

export function getTodayOverview(
  courses: Course[],
  progress: Record<string, CourseProgress>,
  schedule: Schedule,
  now: Date = new Date(),
): TodayOverview {
  const todayIso = dateKey(startOfLocalDay(now));
  const plan = buildMonthPlan(courses, progress, schedule, now, now);
  const day = plan.days.find((item) => item.isToday && item.inMonth) ?? null;
  const lessons = day?.lessons ?? [];
  const minutes = lessons.reduce((sum, item) => sum + item.lesson.estimated_minutes, 0);
  const remainingMinutes = lessons
    .filter((item) => !item.done)
    .reduce((sum, item) => sum + item.lesson.estimated_minutes, 0);

  const ordered = [...courses].sort((left, right) => {
    const leftAt = progress[left.id]?.lastOpenedAt ?? left.createdAt;
    const rightAt = progress[right.id]?.lastOpenedAt ?? right.createdAt;
    return rightAt - leftAt;
  });
  let next: TodayOverview['next'] = null;
  for (const course of ordered) {
    const lesson = nextLesson(course, progress[course.id]);
    if (lesson) {
      next = { course, lesson };
      break;
    }
  }
  const allDone =
    courses.length > 0 &&
    courses.every((course) => {
      const flat = flattenCourse(course);
      return flat.length > 0 && flat.every((item) => isDone(progress[course.id], item.key));
    });

  return {
    dateIso: todayIso,
    day,
    lessons,
    minutes,
    remainingMinutes,
    next,
    allDone,
    hasSchedule: hasAnyCourseSchedule(courses, progress, schedule),
  };
}

/** Ближайшие дни с уроками для мобильного списка «сегодня / завтра / позже». */
export function buildUpcomingGroups(
  courses: Course[],
  progress: Record<string, CourseProgress>,
  schedule: Schedule,
  now: Date = new Date(),
  horizonDays = 21,
): UpcomingGroup[] {
  const today = startOfLocalDay(now);
  const end = addDays(today, horizonDays);
  const daysByIso = new Map<string, PlanDay>();

  const months: Date[] = [];
  let cursor = new Date(today.getFullYear(), today.getMonth(), 1);
  for (let index = 0; index < 14; index += 1) {
    months.push(cursor);
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    if (monthEnd > end) break;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }

  for (const monthDate of months) {
    const plan = buildMonthPlan(courses, progress, schedule, now, monthDate);
    for (const day of plan.days) {
      if (!day.inMonth) continue;
      if (day.date < today || day.date > end) continue;
      if (day.lessons.length === 0) continue;
      if (!daysByIso.has(day.iso)) daysByIso.set(day.iso, day);
    }
  }

  const todayIso = dateKey(today);
  const tomorrowIso = dateKey(addDays(today, 1));
  const days = [...daysByIso.values()].sort((left, right) => left.iso.localeCompare(right.iso));
  const todayDays = days.filter((day) => day.iso === todayIso);
  const tomorrowDays = days.filter((day) => day.iso === tomorrowIso);
  const laterDays = days.filter((day) => day.iso > tomorrowIso);
  const groups: UpcomingGroup[] = [
    { key: 'today', title: 'Сегодня', days: todayDays },
    { key: 'tomorrow', title: 'Завтра', days: tomorrowDays },
    { key: 'later', title: 'Позже', days: laterDays },
  ];
  return groups.filter((group) => group.days.length > 0);
}
