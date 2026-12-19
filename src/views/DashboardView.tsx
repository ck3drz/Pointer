import type { Course, CourseProgress } from '../types';
import { CourseCard } from '../components/CourseCard';
import { ProgressRing } from '../components/Progress';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { TermWarnings } from '../components/TermPanel';
import { OverallPace, TrendSparkline } from '../components/TrendSparkline';
import { trendSeries } from '../lib/pace';
import { TYPE_LABEL } from '../lib/lessonTypes';
import { courseStats, formatMinutes } from '../lib/plan';
import { continueTarget, overviewStats } from '../lib/progressStats';
import { lessonHref } from '../lib/routes';
import { plural } from '../lib/text';
import { AddCourseMenu } from '../components/AddCourseMenu';
import { ArrowRightIcon } from '../components/Icons';

interface DashboardViewProps {
  courses: Course[];
  progress: Record<string, CourseProgress>;
  onDelete: (course: Course) => void;
  onOpenDemo: () => void;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function DashboardView({ courses, progress, onDelete, onOpenDemo }: DashboardViewProps) {
  const overview = overviewStats(courses, progress);
  const target = continueTarget(courses, progress);
  const targetStats = target ? courseStats(target.course, progress[target.course.id]) : null;
  const targetTerm = target ? progress[target.course.id]?.term : undefined;
  const today = new Date();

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

      {target && targetStats ? (
        <a
          href={lessonHref(target.course.id, target.lesson.moduleIndex, target.lesson.lessonIndex)}
          className="group mt-7 flex flex-col gap-5 rounded-xl border border-accent/25 bg-accent-soft/35 p-5 transition hover:border-accent/45 hover:bg-accent-soft/55 sm:flex-row sm:items-center"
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
