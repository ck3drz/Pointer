import type { Course, CourseProgress } from '../types';
import { courseStats, formatMinutes } from '../lib/plan';
import { trendSeries } from '../lib/pace';
import { TrendSparkline } from './TrendSparkline';
import { plural } from '../lib/text';
import { ProgressBar } from './Progress';
import { ArrowRightIcon, ClockIcon, TrashIcon } from './Icons';

interface CourseCardProps {
  course: Course;
  progress?: CourseProgress;
  onDelete: () => void;
}

export function CourseCard({ course, progress, onDelete }: CourseCardProps) {
  const stats = courseStats(course, progress);
  const completed = stats.total > 0 && stats.done === stats.total;

  return (
    <article className="group relative flex flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:border-subtle hover:-translate-y-0.5 hover:shadow-[0_6px_16px_-12px_rgba(17,17,17,0.18)] focus-within:border-subtle focus-within:-translate-y-0.5 focus-within:shadow-[0_6px_16px_-12px_rgba(17,17,17,0.18)]">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          {course.source === 'demo' ? 'Демо-курс' : 'Импорт'}
          {completed && (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] text-accent">пройден</span>
          )}
        </span>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Удалить курс «${course.title}»`}
          className="rounded-md p-1.5 text-muted/70 opacity-0 transition hover:bg-danger/10 hover:text-danger focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40 group-hover:opacity-100"
        >
          <TrashIcon className="h-4 w-4" />
        </button>
      </div>

      <a
        href={`#/course/${course.id}`}
        className="mt-3 block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <h3 className="text-[17px] font-medium leading-snug tracking-tight text-ink">{course.title}</h3>
        {course.goal && (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{course.goal}</p>
        )}
      </a>

      <div className="mt-auto pt-6">
        {progress?.term && (
          <TrendSparkline series={trendSeries(course, progress, progress.term)} className="mb-3" />
        )}
        <div className="flex items-baseline justify-between text-xs text-muted">
          <span>
            Пройдено {stats.done} из {stats.total}
          </span>
          <span>{stats.percent}%</span>
        </div>
        <ProgressBar percent={stats.percent} className="mt-2" />

        <div className="mt-4 flex items-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <ClockIcon className="h-3.5 w-3.5" />
            {formatMinutes(stats.minutesTotal)}
          </span>
          <span>
            {course.modules.length} {plural(course.modules.length, ['модуль', 'модуля', 'модулей'])}
          </span>
          <span className="ml-auto inline-flex items-center gap-1 font-medium text-accent">
            Открыть
            <ArrowRightIcon className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </article>
  );
}
