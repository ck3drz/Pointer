import { useState } from 'react';
import type { Course, CourseProgress } from '../types';
import { courseStats, flattenCourse, formatMinutes, nextLesson } from '../lib/plan';
import { courseHref, lessonHref } from '../lib/routes';
import {
  DAILY_LOADS,
  defaultDeadline,
  defaultStartIso,
  durationDaysBetween,
  isDailyLoad,
  planCourse,
  type DailyLoad,
  type PlanCourseOptions,
} from '../lib/coursePlanning';
import { plural } from '../lib/text';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ClockIcon } from '../components/Icons';

const DURATION_OPTIONS = [
  { days: 28, label: '4 недели' },
  { days: 42, label: '6 недель' },
  { days: 56, label: '8 недель' },
  { days: 84, label: '12 недель' },
];

export function CourseReadyView({
  course,
  progress,
  existingPlan = false,
  onOpenFirstLesson,
  onOpenCourse,
}: {
  course: Course;
  progress?: CourseProgress;
  existingPlan?: boolean;
  onOpenFirstLesson: (options: PlanCourseOptions) => void;
  onOpenCourse: () => void;
}) {
  const [start, setStart] = useState(() => progress?.term?.start ?? defaultStartIso());
  const [deadline, setDeadline] = useState(
    () => progress?.term?.deadline ?? defaultDeadline(start, 28),
  );
  const [load, setLoad] = useState<DailyLoad>(45);
  const [touchedDeadline, setTouchedDeadline] = useState(Boolean(progress?.term));

  const stats = courseStats(course, progress);
  const flat = flattenCourse(course);
  const first = nextLesson(course, progress) ?? flat[0];
  const plan = planCourse(course, { start, load, deadline }, progress);
  const durationDays = durationDaysBetween(start, deadline);

  function changeStart(nextStart: string) {
    if (!nextStart) return;
    setStart(nextStart);
    if (!touchedDeadline && nextStart > deadline) {
      setDeadline(defaultDeadline(nextStart, 28));
    } else if (!touchedDeadline) {
      setDeadline(defaultDeadline(nextStart, durationDays));
    } else if (nextStart > deadline) {
      setDeadline(defaultDeadline(nextStart, 28));
    }
  }

  function changeDuration(days: number) {
    setDeadline(defaultDeadline(start, days));
    setTouchedDeadline(true);
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <a
        href="#/"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Все курсы
      </a>

      <p className="mt-6 inline-flex items-center gap-2 text-[10px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        {existingPlan ? 'Планирование курса' : 'Импорт завершён'}
      </p>
      <h1 className="mt-3 font-display text-4xl leading-tight tracking-tight sm:text-5xl">
        {existingPlan ? 'Запланировать курс' : 'Курс готов'}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
        {existingPlan
          ? 'Выберите дату старта, срок и нагрузку — расписание уроков создастся автоматически.'
          : 'Курс сохранён в библиотеке. Осталось выбрать дату старта и нагрузку — и можно открывать первый урок.'}
      </p>

      <section className="mt-6 rounded-xl border border-accent/25 bg-accent-soft/30 p-5">
        <p className="text-[10px] text-accent">Готовый курс</p>
        <h2 className="wrap-anywhere mt-1 font-display text-2xl leading-snug">
          {course.title}
        </h2>
        <p className="mt-2 text-xs text-muted">
          {course.modules.length} {plural(course.modules.length, ['модуль', 'модуля', 'модулей'])} ·{' '}
          {stats.total} {plural(stats.total, ['урок', 'урока', 'уроков'])} ·{' '}
          {formatMinutes(stats.minutesTotal)}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenFirstLesson({ start, deadline, durationDays, load })}
            disabled={!first}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Открыть первый урок
            <ArrowRightIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenCourse}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Посмотреть курс
          </button>
        </div>
        {first && (
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Первый урок:{' '}
            <a
              href={lessonHref(course.id, first.moduleIndex, first.lessonIndex)}
              className="font-medium text-accent hover:underline"
            >
              {first.lesson.title}
            </a>{' '}
            · {formatMinutes(first.lesson.estimated_minutes)}
          </p>
        )}
      </section>

      <section className="mt-5 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">Дата и нагрузка</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Расписание создаётся сразу и потом меняется в разделе «Расписание».
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-1 text-[11px] text-muted">
            <ClockIcon className="h-3.5 w-3.5" />
            {durationDays} {plural(durationDays, ['день', 'дня', 'дней'])}
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs text-muted">
            Дата старта
            <input
              type="date"
              value={start}
              onChange={(event) => changeStart(event.target.value)}
              className="min-h-11 rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted">
            Срок сдачи
            <input
              type="date"
              value={deadline}
              min={start}
              onChange={(event) => {
                const value = event.target.value;
                if (!value || value < start) return;
                setDeadline(value);
                setTouchedDeadline(true);
              }}
              className="min-h-11 rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </label>
        </div>

        <div className="mt-4">
          <p className="text-xs text-muted">Длительность</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DURATION_OPTIONS.map((option) => {
              const active = deadline === defaultDeadline(start, option.days);
              return (
                <button
                  key={option.days}
                  type="button"
                  onClick={() => changeDuration(option.days)}
                  aria-pressed={active}
                  className={[
                    'min-h-11 rounded-full border px-3.5 py-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                    active
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-muted hover:border-accent/40 hover:text-ink',
                  ].join(' ')}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <fieldset className="mt-5">
          <legend className="text-xs text-muted">Нагрузка в день</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DAILY_LOADS.map((value) => (
              <label
                key={value}
                className={[
                  'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition',
                  load === value
                    ? 'border-accent bg-accent-soft font-medium text-accent'
                    : 'border-line bg-paper/40 text-ink hover:border-accent/40',
                ].join(' ')}
              >
                <input
                  type="radio"
                  name="daily-load"
                  value={value}
                  checked={load === value}
                  onChange={() => {
                    if (isDailyLoad(value)) setLoad(value);
                  }}
                  className="sr-only"
                />
                {value} мин
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-5 rounded-xl border border-line bg-paper/50 p-4 text-sm">
          <p className="font-medium text-ink">
            Автоматическое расписание: {plan.lessonCount}{' '}
            {plural(plan.lessonCount, ['урок', 'урока', 'уроков'])} на{' '}
            {plan.planDays} {plural(plan.planDays, ['день', 'дня', 'дней'])}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {plan.lessonCount > 0
              ? `Первый урок — ${start}, последний запланирован на ${Object.values(plan.schedule).sort().at(-1)}. Если не успеваете к сроку, увеличьте нагрузку или перенесите срок.`
              : 'Все уроки уже пройдены — расписание не требуется.'}
          </p>
          {plan.lessonCount > 0 && Object.values(plan.schedule).sort().at(-1)! > deadline && (
            <p className="mt-2 text-xs text-danger">
              При нагрузке {load} минут в день уроки выходят за срок сдачи. Увеличьте нагрузку или срок.
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenFirstLesson({ start, deadline, durationDays, load })}
            disabled={!first}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Создать расписание и открыть первый урок
            <ArrowRightIcon className="h-4 w-4" />
          </button>
          <a
            href={courseHref(course.id)}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/40"
          >
            Настроить позже
          </a>
        </div>
        {first && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-muted">
            <CheckIcon className="h-3.5 w-3.5 text-accent" />
            Прогресс и заметки сохраняются автоматически.
          </p>
        )}
      </section>
    </div>
  );
}
