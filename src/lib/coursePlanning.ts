import type { Course, CourseProgress, CourseTerm, Schedule } from '../types';
import { addDays, dateKey, startOfLocalDay } from './dates';
import { flattenCourse, isDone } from './plan';
import { scheduleKey } from './schedule';

export const DAILY_LOADS = [15, 30, 45, 60] as const;
export type DailyLoad = (typeof DAILY_LOADS)[number];
export const DEFAULT_DAILY_LOAD: DailyLoad = 45;
export const DURATION_PRESETS = [14, 28, 42, 56, 84] as const;
export const DEFAULT_DURATION_DAYS = 28;

export function isDailyLoad(value: unknown): value is DailyLoad {
  return value === 15 || value === 30 || value === 45 || value === 60;
}

export function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function addDaysToIso(iso: string, days: number): string {
  const date = parseIsoDate(iso) ?? startOfLocalDay(new Date());
  return dateKey(addDays(date, days));
}

export function defaultDeadline(startIso: string, durationDays = DEFAULT_DURATION_DAYS): string {
  return addDaysToIso(startIso, Math.max(0, durationDays - 1));
}

export function defaultStartIso(now: Date = new Date()): string {
  return dateKey(startOfLocalDay(now));
}

export function durationDaysBetween(startIso: string, deadlineIso: string): number {
  const start = parseIsoDate(startIso);
  const deadline = parseIsoDate(deadlineIso);
  if (!start || !deadline) return DEFAULT_DURATION_DAYS;
  const days = Math.round((deadline.getTime() - start.getTime()) / 86_400_000) + 1;
  return Math.max(1, days);
}

export interface PlanCourseOptions {
  start: string;
  load: DailyLoad;
  durationDays?: number;
  deadline?: string;
}

export interface CoursePlan {
  term: CourseTerm;
  schedule: Schedule;
  /** Сколько календарных дней занимает раскладка уроков по нагрузке. */
  planDays: number;
  lessonCount: number;
}

/**
 * Раскладывает оставшиеся уроки курса по дням от даты старта с заданной нагрузкой.
 * Ключи расписания остаются прежними: `<courseId>::<moduleIndex>.<lessonIndex>`.
 */
export function planCourse(
  course: Course,
  options: PlanCourseOptions,
  progress?: CourseProgress,
): CoursePlan {
  const start = options.start || defaultStartIso();
  const durationDays = options.durationDays ?? DEFAULT_DURATION_DAYS;
  const deadline =
    options.deadline && options.deadline >= start
      ? options.deadline
      : defaultDeadline(start, durationDays);
  const startDate = parseIsoDate(start) ?? startOfLocalDay(new Date());
  const load = isDailyLoad(options.load) ? options.load : DEFAULT_DAILY_LOAD;

  const schedule: Schedule = {};
  let dayOffset = 0;
  let usedMinutes = 0;
  let lessonCount = 0;

  for (const item of flattenCourse(course)) {
    if (progress && isDone(progress, item.key)) continue;
    const minutes = Math.max(1, item.lesson.estimated_minutes || 0);
    if (usedMinutes > 0 && usedMinutes + minutes > load) {
      dayOffset += 1;
      usedMinutes = 0;
    }
    const iso = dateKey(addDays(startDate, dayOffset));
    schedule[scheduleKey(course.id, item.key)] = iso;
    usedMinutes += minutes;
    lessonCount += 1;
  }

  return {
    term: { start, deadline },
    schedule,
    planDays: lessonCount > 0 ? dayOffset + 1 : 0,
    lessonCount,
  };
}

export function hasCourseSchedule(courseId: string, schedule: Schedule): boolean {
  const prefix = `${courseId}::`;
  return Object.keys(schedule).some((key) => key.startsWith(prefix));
}

export function hasAnySchedule(courses: Course[], progress: Record<string, CourseProgress>, schedule: Schedule): boolean {
  if (Object.keys(schedule).length > 0) return true;
  return courses.some((course) => Boolean(progress[course.id]?.term));
}
