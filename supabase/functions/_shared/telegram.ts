export interface TelegramPlanLesson {
  courseId: string;
  lessonKey: string;
  courseTitle: string;
  moduleTitle: string;
  lessonTitle: string;
  minutes: number;
  skills?: string[];
  done?: boolean;
}

export interface TelegramDailyPlan {
  date: string;
  lessons: TelegramPlanLesson[];
}

const MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const MAX_MESSAGE_LENGTH = 3900;

export function planPlural(value: number, forms: [string, string, string]): string {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

export function formatPlanDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return isoDate;
  return `${day} ${MONTHS[month - 1]}`;
}

export function formatMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} мин`;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return rest === 0 ? `${hours} ч` : `${hours} ч ${rest} мин`;
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function cleanLesson(lesson: Record<string, unknown>): TelegramPlanLesson | null {
  const lessonTitle = cleanText(lesson.lessonTitle, 200);
  if (!lessonTitle || typeof lesson.minutes !== 'number' || !Number.isFinite(lesson.minutes)) {
    return null;
  }
  const skills = Array.isArray(lesson.skills)
    ? lesson.skills
        .map((skill) => cleanText(skill, 200))
        .filter(Boolean)
        .slice(0, 10)
    : [];
  return {
    courseId: cleanText(lesson.courseId, 200),
    lessonKey: cleanText(lesson.lessonKey, 40),
    courseTitle: cleanText(lesson.courseTitle, 160),
    moduleTitle: cleanText(lesson.moduleTitle, 160),
    lessonTitle,
    minutes: Math.max(0, Math.round(lesson.minutes)),
    skills,
    done: lesson.done === true,
  };
}

function parsePlan(value: unknown): TelegramDailyPlan | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.date !== 'string' || !Array.isArray(record.lessons)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date)) return null;
  const lessons: TelegramPlanLesson[] = [];
  for (const item of record.lessons) {
    if (typeof item !== 'object' || item === null) continue;
    const lesson = cleanLesson(item as Record<string, unknown>);
    if (lesson) lessons.push(lesson);
  }
  if (lessons.length === 0) return null;
  return { date: record.date, lessons };
}

function limitText(text: string): string {
  return text.length <= MAX_MESSAGE_LENGTH
    ? text
    : `${text.slice(0, MAX_MESSAGE_LENGTH - 1).trimEnd()}…`;
}

function lessonLine(
  lesson: TelegramPlanLesson,
  index: number,
  showCourse: boolean,
): string {
  const prefix = showCourse && lesson.courseTitle ? `${lesson.courseTitle}: ` : '';
  return `${index + 1}. ${prefix}${lesson.lessonTitle} — ${formatMinutes(lesson.minutes)}`;
}

function uniqueSkills(lessons: TelegramPlanLesson[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const lesson of lessons) {
    for (const skill of lesson.skills ?? []) {
      const key = skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(skill);
      if (result.length >= 6) return result;
    }
  }
  return result;
}

export function formatMorningMessage(rawPlan: unknown): string | null {
  const plan = parsePlan(rawPlan);
  if (!plan) return null;
  const lessons = plan.lessons.slice(0, 20);
  const totalMinutes = plan.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const courseCount = new Set(plan.lessons.map((lesson) => lesson.courseTitle).filter(Boolean)).size;
  const lines = [`План на сегодня, ${formatPlanDate(plan.date)}`, ''];

  lessons.forEach((lesson, index) => {
    lines.push(lessonLine(lesson, index, courseCount > 1));
  });
  if (plan.lessons.length > lessons.length) {
    lines.push(`…и ещё ${plan.lessons.length - lessons.length}`);
  }
  lines.push(
    '',
    `Всего: ${plan.lessons.length} ${planPlural(plan.lessons.length, ['урок', 'урока', 'уроков'])} · ${formatMinutes(totalMinutes)}`,
  );
  return limitText(lines.join('\n'));
}

export function formatEveningMessage(rawPlan: unknown, rawTomorrow: unknown): string | null {
  const plan = parsePlan(rawPlan);
  if (!plan) return null;
  const tomorrow = parsePlan(rawTomorrow);
  const total = plan.lessons.length;
  const doneLessons = plan.lessons.filter((lesson) => lesson.done === true);
  const remaining = plan.lessons.filter((lesson) => lesson.done !== true);
  const allDone = total > 0 && doneLessons.length === total;
  const totalMinutes = plan.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const doneMinutes = doneLessons.reduce((sum, lesson) => sum + lesson.minutes, 0);

  const lines = [`Итог дня, ${formatPlanDate(plan.date)}`, ''];
  if (allDone) {
    lines.push(
      `Выполнено: ${total} из ${total} ${planPlural(total, ['урока', 'уроков', 'уроков'])} · ${formatMinutes(totalMinutes)}.`,
    );
  } else {
    lines.push(
      `Выполнено: ${doneLessons.length} из ${total} · ${formatMinutes(doneMinutes)} из ${formatMinutes(totalMinutes)}.`,
    );
  }

  const skills = uniqueSkills(doneLessons);
  if (skills.length > 0) {
    lines.push('', 'Навыки за сегодня:');
    skills.slice(0, 5).forEach((skill) => lines.push(`• ${skill}`));
    if (uniqueSkills(doneLessons).length > 5) lines.push('…и ещё');
  } else if (doneLessons.length > 0) {
    lines.push('', 'Пройдено:');
    doneLessons.slice(0, 5).forEach((lesson) => lines.push(`• ${lesson.lessonTitle}`));
    if (doneLessons.length > 5) lines.push(`…и ещё ${doneLessons.length - 5}`);
  }

  if (!allDone) {
    lines.push('', 'Осталось:');
    remaining.slice(0, 5).forEach((lesson) => {
      lines.push(`• ${lesson.lessonTitle} — ${formatMinutes(lesson.minutes)}`);
    });
    if (remaining.length > 5) lines.push(`…и ещё ${remaining.length - 5}`);
  } else {
    lines.push('');
    if (tomorrow && tomorrow.lessons.length > 0) {
      const tomorrowMinutes = tomorrow.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
      const tomorrowLessons = tomorrow.lessons.slice(0, 5);
      lines.push(
        `Завтра: ${tomorrow.lessons.length} ${planPlural(tomorrow.lessons.length, ['урок', 'урока', 'уроков'])} · ${formatMinutes(tomorrowMinutes)}`,
      );
      tomorrowLessons.forEach((lesson, index) => {
        lines.push(`${index + 1}. ${lesson.lessonTitle} — ${formatMinutes(lesson.minutes)}`);
      });
      if (tomorrow.lessons.length > tomorrowLessons.length) {
        lines.push(`…и ещё ${tomorrow.lessons.length - tomorrowLessons.length}`);
      }
    } else {
      lines.push('Завтра уроков по плану нет.');
    }
  }

  return limitText(lines.join('\n'));
}
