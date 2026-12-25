import type { AppState } from '../types';
import { addDays, dateKey, startOfLocalDay } from './dates';

export const TELEGRAM_PLAN_DAYS = 35;

export interface TelegramPlanLesson {
  courseId: string;
  lessonKey: string;
  courseTitle: string;
  moduleTitle: string;
  lessonTitle: string;
  minutes: number;
  skills: string[];
  done: boolean;
}

export interface TelegramDailyPlan {
  date: string;
  lessons: TelegramPlanLesson[];
}

/**
 * Собирает минимальную проекцию для Telegram: только названия, длительность,
 * навыки и отметка выполнения. Заметки и содержимое уроков сюда не попадают.
 */
export function buildTelegramDailyPlans(
  state: Pick<AppState, 'courses' | 'progress' | 'schedule'>,
  now: Date = new Date(),
  days: number = TELEGRAM_PLAN_DAYS,
): TelegramDailyPlan[] {
  const horizon = Math.max(1, Math.min(TELEGRAM_PLAN_DAYS, Math.floor(days)));
  const start = startOfLocalDay(now);
  const startKey = dateKey(start);
  const endKey = dateKey(addDays(start, horizon - 1));
  const byDate = new Map<string, TelegramPlanLesson[]>();

  for (const course of state.courses) {
    const courseProgress = state.progress[course.id];
    course.modules.forEach((module, moduleIndex) => {
      module.lessons.forEach((lesson, lessonIndex) => {
        const lessonKey = `${moduleIndex}.${lessonIndex}`;
        const dueDate = state.schedule[`${course.id}::${lessonKey}`];
        if (!dueDate || dueDate < startKey || dueDate > endKey) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return;

        const skills = Array.isArray(lesson.skills)
          ? lesson.skills
              .map((skill) => skill.trim())
              .filter(Boolean)
              .slice(0, 10)
          : [];
        const entry: TelegramPlanLesson = {
          courseId: course.id,
          lessonKey,
          courseTitle: course.title,
          moduleTitle: module.title,
          lessonTitle: lesson.title,
          minutes: lesson.estimated_minutes,
          skills,
          done: Boolean(courseProgress?.done[lessonKey]),
        };
        const list = byDate.get(dueDate);
        if (list) list.push(entry);
        else byDate.set(dueDate, [entry]);
      });
    });
  }

  return [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, lessons]) => ({ date, lessons }));
}

/** Стабильная подпись состояния выполнения: заметки и прокрутка её не меняют. */
export function telegramDoneSignature(
  state: Pick<AppState, 'courses' | 'progress'>,
): string {
  return state.courses
    .map((course) => {
      const done = state.progress[course.id]?.done ?? {};
      const keys = Object.keys(done)
        .filter((key) => done[key] === true)
        .sort();
      return `${course.id}:${keys.join(',')}`;
    })
    .join('|');
}
