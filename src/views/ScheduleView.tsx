import type { Course, CourseProgress, Schedule } from '../types';
import { MonthCalendar } from '../components/MonthCalendar';
import { WeekActivity } from '../components/WeekActivity';
import { hasCourseSchedule } from '../lib/coursePlanning';
import { buildUpcomingGroups } from '../lib/today';
import { formatMinutes } from '../lib/plan';
import { lessonHref } from '../lib/routes';
import { plural } from '../lib/text';
import { ArrowRightIcon } from '../components/Icons';

interface ScheduleViewProps {
  courses: Course[];
  progress: Record<string, CourseProgress>;
  schedule: Schedule;
  onMoveLesson: (courseId: string, lessonKey: string, iso: string) => void;
  onResetLesson: (courseId: string, lessonKey: string) => void;
  onShiftQueueWeek?: () => void;
  canUndoWeekShift?: boolean;
  onUndoWeekShift?: () => void;
}

export function ScheduleView({
  courses,
  progress,
  schedule,
  onMoveLesson,
  onResetLesson,
  onShiftQueueWeek,
  canUndoWeekShift = false,
  onUndoWeekShift,
}: ScheduleViewProps) {
  const unscheduled = courses.filter(
    (course) => !hasCourseSchedule(course.id, schedule) && !progress[course.id]?.term,
  );
  const upcoming = buildUpcomingGroups(courses, progress, schedule, new Date(), 14);

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">Расписание</h1>
          <p className="mt-2 text-sm text-muted">Активность за неделю и уроки по дням месяца.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onShiftQueueWeek && courses.length > 0 && (
            <button
              type="button"
              onClick={onShiftQueueWeek}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Перенести очередь на неделю
            </button>
          )}
          {canUndoWeekShift && onUndoWeekShift && (
            <button
              type="button"
              onClick={onUndoWeekShift}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Отменить перенос
            </button>
          )}
        </div>
      </header>

      {courses.length > 0 && unscheduled.length > 0 && (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft/35 p-4">
          <div className="min-w-0">
            <p className="font-medium text-ink">Расписание ещё не создано</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              {unscheduled.length === 1
                ? `Настройте дату старта и нагрузку для курса «${unscheduled[0].title}».`
                : `Настройте дату старта и нагрузку: ${unscheduled.length} ${plural(unscheduled.length, ['курс', 'курса', 'курсов'])} без плана.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`#/course/${unscheduled[0].id}/ready`}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              Запланировать курс
              <ArrowRightIcon className="h-4 w-4" />
            </a>
            {unscheduled.slice(1).map((course) => (
              <a
                key={course.id}
                href={`#/course/${course.id}/ready`}
                className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/40"
              >
                {course.title}
              </a>
            ))}
          </div>
        </section>
      )}

      <div className="mt-8">
        <WeekActivity courses={courses} progress={progress} />
      </div>

      <section className="mt-8 lg:hidden" aria-label="Ближайшие уроки">
        <h2 className="text-xl font-medium tracking-tight">Сегодня, завтра и позже</h2>
        {upcoming.length === 0 ? (
          <p className="mt-2 text-sm leading-relaxed text-muted">
            На ближайшие две недели уроков нет. Можно открыть курс и продолжить с любого места.
          </p>
        ) : (
          <div className="mt-3 space-y-4">
            {upcoming.map((group) => (
              <section key={group.key} aria-label={group.title}>
                <h3 className="text-xs font-medium text-muted">{group.title}</h3>
                <div className="mt-2 space-y-2">
                  {group.days.map((day) => (
                    <div key={day.iso} className="rounded-xl border border-line bg-surface p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-medium text-ink">
                          {day.date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
                        </p>
                        <span className="text-[11px] text-muted">
                          {formatMinutes(day.minutes)}
                        </span>
                      </div>
                      <ul className="mt-2 space-y-1.5">
                        {day.lessons.map((item) => (
                          <li key={`${item.courseId}-${item.key}`}>
                            <a
                              href={lessonHref(item.courseId, item.moduleIndex, item.lessonIndex)}
                              className={[
                                'flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm transition hover:bg-paper',
                                item.done ? 'text-muted' : 'text-ink',
                              ].join(' ')}
                            >
                              <span className="min-w-0">
                                <span className="wrap-anywhere block font-medium">
                                  {item.lesson.title}
                                </span>
                                <span className="block text-[11px] text-muted">
                                  {item.courseTitle} · {formatMinutes(item.lesson.estimated_minutes)}
                                </span>
                              </span>
                              <ArrowRightIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      <div className="mt-8">
        <MonthCalendar
          courses={courses}
          progress={progress}
          schedule={schedule}
          onMoveLesson={onMoveLesson}
          onResetLesson={onResetLesson}
        />
      </div>
    </div>
  );
}
