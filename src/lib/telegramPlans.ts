import type { AppState, Lesson } from '../types';
import { addDays, dateKey, startOfLocalDay } from './dates';
import { buildMonthPlan } from './monthPlan';
import { scheduleKey } from './schedule';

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

function telegramLesson(
  courseId: string,
  lessonKey: string,
  courseTitle: string,
  moduleTitle: string,
  lesson: Lesson,
  done: boolean,
): TelegramPlanLesson {
  const skills = Array.isArray(lesson.skills)
    ? lesson.skills
        .map((skill) => skill.trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];
  return {
    courseId,
    lessonKey,
    courseTitle,
    moduleTitle,
    lessonTitle: lesson.title,
    minutes: lesson.estimated_minutes,
    skills,
    done,
  };
}

/**
 * Собирает минимальную проекцию для Telegram: только названия, длительность,
 * навыки и отметка выполнения. Заметки и содержимое уроков сюда не попадают.
 *
 * Уроки из явного расписания сохраняют свои даты, а остальные раскладываются
 * динамически через тот же планировщик, что и экран «Сегодня»: с учётом
 * нагрузки дня, порядка курсов и переносов просроченных уроков.
 */
export function buildTelegramDailyPlans(
  state: Pick<AppState, 'courses' | 'progress' | 'schedule'>,
  now: Date = new Date(),
  days: number = TELEGRAM_PLAN_DAYS,
): TelegramDailyPlan[] {
  const horizon = Math.max(1, Math.min(TELEGRAM_PLAN_DAYS, Math.floor(days)));
  const start = startOfLocalDay(now);
  const startKey = dateKey(start);
  const end = addDays(start, horizon - 1);
  const endKey = dateKey(end);
  const byDate = new Map<string, TelegramPlanLesson[]>();
  const seen = new Set<string>();

  function addLesson(date: string, lesson: TelegramPlanLesson): void {
    if (date < startKey || date > endKey) return;
    const key = `${date}::${lesson.courseId}::${lesson.lessonKey}`;
    if (seen.has(key)) return;
    seen.add(key);
    const list = byDate.get(date);
    if (list) list.push(lesson);
    else byDate.set(date, [lesson]);
  }

  for (const course of state.courses) {
    const courseProgress = state.progress[course.id];
    course.modules.forEach((module, moduleIndex) => {
      module.lessons.forEach((lesson, lessonIndex) => {
        const lessonKey = `${moduleIndex}.${lessonIndex}`;
        const dueDate = state.schedule[scheduleKey(course.id, lessonKey)];
        if (!dueDate || dueDate < startKey || dueDate > endKey) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return;
        addLesson(
          dueDate,
          telegramLesson(
            course.id,
            lessonKey,
            course.title,
            module.title,
            lesson,
            Boolean(courseProgress?.done[lessonKey]),
          ),
        );
      });
    });
  }

  for (
    let monthDate = new Date(start.getFullYear(), start.getMonth(), 1);
    monthDate <= end;
    monthDate = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1)
  ) {
    const plan = buildMonthPlan(state.courses, state.progress, state.schedule, now, monthDate);
    for (const day of plan.days) {
      if (!day.inMonth || day.iso < startKey || day.iso > endKey) continue;
      for (const item of day.lessons) {
        addLesson(
          day.iso,
          telegramLesson(
            item.courseId,
            item.key,
            item.courseTitle,
            item.moduleTitle,
            item.lesson,
            item.done || Boolean(state.progress[item.courseId]?.done[item.key]),
          ),
        );
      }
    }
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
