import type { Course, CourseProgress, Schedule } from '../types';
import { CourseCard } from '../components/CourseCard';
import { ProgressRing } from '../components/Progress';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { TermWarnings } from '../components/TermPanel';
import { OverallPace, TrendSparkline } from '../components/TrendSparkline';
import { trendSeries } from '../lib/pace';
import { TYPE_LABEL } from '../lib/lessonTypes';
import { courseStats, formatMinutes } from '../lib/plan';
import { getTodayOverview } from '../lib/today';
import { continueTarget, overviewStats } from '../lib/progressStats';
import { lessonHref } from '../lib/routes';
import { plural } from '../lib/text';
import { AddCourseMenu } from '../components/AddCourseMenu';
import { ArrowRightIcon, CheckIcon } from '../components/Icons';

interface DashboardViewProps {
  courses: Course[];
  progress: Record<string, CourseProgress>;
  schedule: Schedule;
  onDelete: (course: Course) => void;
  onOpenDemo: () => void;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function DashboardView({
  courses,
  progress,
  schedule,
  onDelete,
  onOpenDemo,
}: DashboardViewProps) {
  const overview = overviewStats(courses, progress);
  const target = continueTarget(courses, progress);
  const targetStats = target ? courseStats(target.course, progress[target.course.id]) : null;
  const targetTerm = target ? progress[target.course.id]?.term : undefined;
  const today = new Date();
  const todayInfo = getTodayOverview(courses, progress, schedule, today);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] text-muted">Личный кабинет</p>
          <h1 className="mt-2 font-display text-4xl leading-none tracking-tight sm:text-5xl">
            Мои курсы
          </h1>
          <p className="mt-2 text-sm text-muted">
            {capitalize(
              today.toLocaleDateString('ru-RU', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              }),
            )}{' '}
            · {overview.courses} {plural(overview.courses, ['курс', 'курса', 'курсов'])} ·{' '}
            {overview.done} из {overview.lessons} уроков пройдено
          </p>
        </div>
        <AddCourseMenu onOpenDemo={onOpenDemo} />
      </header>

      <section
        aria-label="Сегодня"
        className="mt-7 rounded-xl border border-line bg-surface p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-[10px] text-muted">Сегодня</p>
            <h2 className="mt-1 font-display text-xl leading-snug">
              {todayInfo.allDone
                ? 'Все курсы завершены'
                : todayInfo.hasSchedule
                  ? todayInfo.lessons.length > 0
                    ? `План на сегодня · ${todayInfo.lessons.length} ${plural(todayInfo.lessons.length, ['урок', 'урока', 'уроков'])}`
                    : 'На сегодня уроков нет'
                  : 'Расписание ещё не создано'}
            </h2>
          </div>
          <span className="text-xs text-muted">
            {capitalize(
              today.toLocaleDateString('ru-RU', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              }),
            )}
          </span>
        </div>

        {todayInfo.allDone ? (
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Все уроки во всех курсах пройдены. Можно вернуться к заметкам или добавить новый курс.
          </p>
        ) : todayInfo.hasSchedule ? (
          <>
            {todayInfo.lessons.length > 0 ? (
              <>
                <p className="mt-2 text-sm text-muted">
                  Длительность сегодняшней сессии: {formatMinutes(todayInfo.minutes)}
                  {todayInfo.remainingMinutes !== todayInfo.minutes
                    ? ` · осталось ${formatMinutes(todayInfo.remainingMinutes)}`
                    : ''}
                </p>
                <ul className="mt-3 space-y-2">
                  {todayInfo.lessons.slice(0, 4).map((item) => (
                    <li key={`${item.courseId}-${item.key}`}>
                      <a
                        href={lessonHref(item.courseId, item.moduleIndex, item.lessonIndex)}
                        className="group flex items-center gap-2.5 rounded-lg border border-line/70 bg-paper/40 px-3 py-2 text-sm transition hover:border-accent/40 hover:bg-accent-soft/25 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_-8px_rgba(17,17,17,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        <span
                          className={[
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                            item.done
                              ? 'border-accent bg-accent text-on-accent'
                              : 'border-line text-transparent',
                          ].join(' ')}
                          aria-hidden="true"
                        >
                          <CheckIcon className="h-3 w-3" />
                        </span>
                        <span className={`min-w-0 flex-1 ${item.done ? 'text-muted' : 'text-ink'}`}>
                          <span className="wrap-anywhere block font-medium">{item.lesson.title}</span>
                          <span className="mt-0.5 block text-[11px] text-muted">
                            {item.courseTitle} · {formatMinutes(item.lesson.estimated_minutes)}
                          </span>
                        </span>
                        <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted/50 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                      </a>
                    </li>
                  ))}
                </ul>
                {todayInfo.lessons.length > 4 && (
                  <p className="mt-2 text-[11px] text-muted">
                    И ещё {todayInfo.lessons.length - 4}...
                  </p>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-muted">
                По плану на сегодня уроков нет — можно отдохнуть или открыть расписание и перенести
                занятие.
              </p>
            )}
            {todayInfo.next && (
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Ближайший урок:{' '}
                <a
                  href={lessonHref(
                    todayInfo.next.course.id,
                    todayInfo.next.lesson.moduleIndex,
                    todayInfo.next.lesson.lessonIndex,
                  )}
                  className="font-medium text-accent hover:underline"
                >
                  {todayInfo.next.lesson.lesson.title}
                </a>{' '}
                · {todayInfo.next.course.title} · {formatMinutes(todayInfo.next.lesson.lesson.estimated_minutes)}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Выберите дату старта, срок и нагрузку — расписание уроков создастся автоматически.
            </p>
            {courses[0] && (
              <a
                href={`#/course/${courses[0].id}/ready`}
                className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
              >
                Запланировать курс
                <ArrowRightIcon className="h-4 w-4" />
              </a>
            )}
          </>
        )}
      </section>

      {target && targetStats ? (
        <a
          href={lessonHref(target.course.id, target.lesson.moduleIndex, target.lesson.lessonIndex)}
          className="group mt-7 flex flex-col gap-5 rounded-xl border border-accent/25 bg-accent-soft/35 p-5 transition hover:border-accent/45 hover:bg-accent-soft/55 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-16px_rgba(17,17,17,0.2)] sm:flex-row sm:items-center"
        >
          <ProgressRing percent={targetStats.percent} size={84} stroke={6} />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] text-accent">Продолжить обучение</p>
            <p className="mt-1 truncate font-display text-xl leading-snug">{target.course.title}</p>
            <p className="wrap-anywhere mt-1 text-sm text-muted">
              Следующий шаг: {target.lesson.lesson.title}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {target.lesson.moduleTitle} · {TYPE_LABEL[target.lesson.lesson.type]} ·{' '}
              {formatMinutes(target.lesson.lesson.estimated_minutes)}
            </p>
          </div>
          {targetTerm && (
            <div className="w-full shrink-0 sm:w-80">
              <TrendSparkline
                series={trendSeries(target.course, progress[target.course.id], targetTerm)}
                projectedMinutes={target.lesson.lesson.estimated_minutes}
                className="h-24"
              />
              <p className="mt-1 text-[11px] text-muted">
                План и факт · пунктир: +{formatMinutes(target.lesson.lesson.estimated_minutes)}, если отметить следующий урок
              </p>
            </div>
          )}
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent">
            Продолжить
            <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </a>
      ) : (
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft/35 p-5">
          <div>
            <p className="font-display text-xl">Все курсы пройдены</p>
            <p className="mt-1 text-sm text-muted">
              Отличная работа. Можно вернуться к заметкам или импортировать новый курс.
            </p>
          </div>
          <AddCourseMenu onOpenDemo={onOpenDemo} variant="secondary" />
        </div>
      )}

      <OverallPace courses={courses} progress={progress} />
      <TermWarnings courses={courses} progress={progress} />

      <div className="mt-6">
        <ActivityHeatmap courses={courses} progress={progress} />
      </div>

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] text-muted">Библиотека</p>
            <h2 className="mt-1 font-display text-2xl tracking-tight">Все курсы</h2>
          </div>
          <AddCourseMenu onOpenDemo={onOpenDemo} variant="link" />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <CourseCard
              key={course.id}
              course={course}
              progress={progress[course.id]}
              onDelete={() => onDelete(course)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
