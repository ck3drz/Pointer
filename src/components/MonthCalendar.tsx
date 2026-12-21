import { useMemo, useState } from 'react';
import type { DragEvent } from 'react';
import type { Course, CourseProgress, Schedule } from '../types';
import { buildMonthPlan, DAILY_MINUTES } from '../lib/monthPlan';
import { addDays, dateKey, MONTHS_NOMINATIVE, WEEKDAYS_SHORT } from '../lib/dates';
import { formatMinutes } from '../lib/plan';
import { lessonHref } from '../lib/routes';
import { plural } from '../lib/text';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ClockIcon } from './Icons';
import { scheduleKey } from '../lib/schedule';
import { ProgressBar } from './Progress';

interface MonthCalendarProps {
  courses: Course[];
  progress: Record<string, CourseProgress>;
  schedule: Schedule;
  onMoveLesson: (courseId: string, lessonKey: string, iso: string) => void;
  onResetLesson: (courseId: string, lessonKey: string) => void;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function MonthCalendar({
  courses,
  progress,
  schedule,
  onMoveLesson,
  onResetLesson,
}: MonthCalendarProps) {
  const [monthDate, setMonthDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedIso, setSelectedIso] = useState(() => dateKey(new Date()));
  const [dropIso, setDropIso] = useState<string | null>(null);
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [menuDate, setMenuDate] = useState('');

  const plan = useMemo(
    () => buildMonthPlan(courses, progress, schedule, new Date(), monthDate),
    [courses, progress, schedule, monthDate],
  );

  const selected =
    plan.days.find((day) => day.iso === selectedIso && day.inMonth) ??
    plan.days.find((day) => day.inMonth && day.isToday) ??
    plan.days.find((day) => day.inMonth) ??
    plan.days[0];

  const firstWeekday = (plan.monthStart.getDay() + 6) % 7;
  const daysInMonth = new Date(
    plan.monthStart.getFullYear(),
    plan.monthStart.getMonth() + 1,
    0,
  ).getDate();
  const weekCount = Math.ceil((firstWeekday + daysInMonth) / 7);
  const visibleDays = plan.days.slice(0, weekCount * 7);

  const doneToday = selected.lessons.filter((item) => item.done).length;
  const dayPercent =
    selected.lessons.length === 0
      ? 0
      : Math.round((doneToday / selected.lessons.length) * 100);

  const now = new Date();
  const maxMonth = new Date(now.getFullYear(), now.getMonth() + 12, 1);
  const canGoNext = monthDate < maxMonth;

  function shiftMonth(delta: number) {
    if (delta > 0 && !canGoNext) return;
    const next = new Date(monthDate.getFullYear(), monthDate.getMonth() + delta, 1);
    const isCurrent = next.getFullYear() === now.getFullYear() && next.getMonth() === now.getMonth();
    setMonthDate(next);
    setSelectedIso(isCurrent ? dateKey(now) : dateKey(next));
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>, iso: string) {
    event.preventDefault();
    const raw =
      event.dataTransfer.getData('application/json') ||
      event.dataTransfer.getData('text/plain');
    setDropIso(null);
    if (!raw) return;

    try {
      const payload = JSON.parse(raw) as { courseId?: string; key?: string };
      if (payload.courseId && payload.key) {
        onMoveLesson(payload.courseId, payload.key, iso);
        setSelectedIso(iso);
        return;
      }
    } catch {
      const separator = raw.lastIndexOf('::');
      if (separator > 0) {
        onMoveLesson(raw.slice(0, separator), raw.slice(separator + 2), iso);
        setSelectedIso(iso);
      }
    }
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] text-muted">Расписание</p>
          <h2 className="mt-1 font-display text-2xl tracking-tight">Календарь учёбы</h2>
          <p className="mt-1 text-xs text-muted">
            {plan.isPastMonth ? (
              'История завершённых уроков'
            ) : (
              <>
                <span className="sm:hidden">
                  Ориентир {DAILY_MINUTES} минут в день · выберите день, чтобы увидеть уроки
                </span>
                <span className="hidden sm:inline">
                  {plan.isCurrentMonth
                    ? `Ориентир ${DAILY_MINUTES} минут в день · перетащите урок, чтобы изменить день`
                    : 'Предварительный план · перетащите урок, чтобы изменить день'}
                </span>
              </>
            )}
          </p>
        </div>
        {!plan.isPastMonth && plan.overflowLessons > 0 && (
          <p className="text-[11px] text-muted">
            После месяца останется {plan.overflowLessons}{' '}
            {plural(plan.overflowLessons, ['урок', 'урока', 'уроков'])} ({formatMinutes(plan.overflowMinutes)})
          </p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-line bg-surface p-3 sm:p-4">
          <div className="flex items-center justify-between gap-3">
          <p className="font-display text-lg leading-none">
            {MONTHS_NOMINATIVE[monthDate.getMonth()]} {monthDate.getFullYear()}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Предыдущий месяц"
              className="rounded-full border border-line bg-surface p-1.5 text-muted transition hover:border-accent/40 hover:text-ink"
            >
              <ArrowLeftIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              disabled={!canGoNext}
              aria-label="Следующий месяц"
              className="rounded-full border border-line bg-surface p-1.5 text-muted transition hover:border-accent/40 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[9px] text-muted">
          {WEEKDAYS_SHORT.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="mt-1.5 grid grid-cols-7 gap-1 sm:gap-1.5">
          {visibleDays.map((day) => {
            if (!day.inMonth) {
              return (
                <span
                  key={day.iso}
                  aria-hidden="true"
                  className="flex min-h-[3rem] flex-col items-center rounded-lg p-1 opacity-35 sm:min-h-[3.6rem]"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] tabular-nums text-muted">
                    {day.dayNumber}
                  </span>
                </span>
              );
            }

            const active = day.iso === selected.iso;
            return (
              <button
                key={day.iso}
                type="button"
                onClick={() => setSelectedIso(day.iso)}
                aria-pressed={active}
                aria-label={`${capitalize(
                  day.date.toLocaleDateString('ru-RU', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  }),
                )}${day.lessons.length > 0 ? `, ${day.lessons.length} ${plural(day.lessons.length, ['урок', 'урока', 'уроков'])}` : ''}`}
                onDragOver={(event) => {
                  if (day.isPast) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDropIso(day.iso);
                }}
                onDragLeave={() =>
                  setDropIso((current) => (current === day.iso ? null : current))
                }
                onDrop={(event) => {
                  if (day.isPast) return;
                  handleDrop(event, day.iso);
                }}
                className={[
                  'flex min-h-[3rem] flex-col items-center rounded-lg border p-1 text-center transition sm:min-h-[3.6rem]',
                  active
                    ? 'border-accent/50 bg-accent-soft/45'
                    : 'border-line/60 bg-paper/30 hover:border-accent/40',
                  dropIso === day.iso ? 'ring-2 ring-accent ring-offset-1' : '',
                ].join(' ')}
              >
                <span
                  className={[
                    'flex h-6 w-6 items-center justify-center rounded-full text-[11px] tabular-nums',
                    active
                      ? 'bg-accent font-medium text-on-accent'
                      : day.isToday
                        ? 'text-accent ring-1 ring-accent/40'
                        : day.isPast
                          ? 'text-muted'
                          : 'text-ink',
                  ].join(' ')}
                >
                  {day.dayNumber}
                </span>

                {day.lessons.length > 0 && (
                  <span className="mt-1 flex items-center gap-0.5">
                    {day.lessons.slice(0, 3).map((lesson, index) => (
                      <span
                        key={`${lesson.courseId}-${lesson.key}-${index}`}
                        className={`h-1.5 w-1.5 rounded-full ${
                          lesson.done ? 'bg-accent/40' : 'bg-accent'
                        }`}
                      />
                    ))}
                    {day.lessons.length > 3 && (
                      <span className="text-[8px] leading-none text-muted">+</span>
                    )}
                  </span>
                )}

                {day.minutes > 0 && (
                  <span className="mt-0.5 hidden text-[9px] leading-none text-muted sm:block">
                    {day.minutes} мин
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-xl leading-tight">
            {capitalize(
              selected.date.toLocaleDateString('ru-RU', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              }),
            )}
          </h3>
          <span className="text-xs text-muted">
            {selected.lessons.length > 0
              ? `${selected.lessons.length} ${plural(selected.lessons.length, ['урок', 'урока', 'уроков'])} · ${formatMinutes(selected.minutes)}`
              : 'без уроков'}
          </span>
        </div>

        {selected.lessons.length === 0 ? (
          <p className="mt-3 text-sm leading-relaxed text-muted">
            На этот день ничего не запланировано — можно отдохнуть или выбрать другой день.
          </p>
        ) : (
          <ul className="mt-3 space-y-2 lg:max-h-[26rem] lg:overflow-y-auto lg:pr-1">
            {selected.lessons.map((item) => {
              const moved =
                !item.done && Boolean(schedule[scheduleKey(item.courseId, item.key)]);

              const itemKey = `${item.courseId}::${item.key}`;
              const menuOpen = menuKey === itemKey;
              const todayIso = dateKey(new Date());
              return (
                <li key={`${item.courseId}-${item.key}`} className="min-w-0">
                  <div className="flex min-w-0 items-stretch gap-1">
                    <a
                      href={lessonHref(item.courseId, item.moduleIndex, item.lessonIndex)}
                      draggable={!item.done}
                      onDragStart={(event) => {
                        if (item.done) return;
                        const payload = JSON.stringify({ courseId: item.courseId, key: item.key });
                        event.dataTransfer.setData('application/json', payload);
                        event.dataTransfer.setData('text/plain', `${item.courseId}::${item.key}`);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      className={[
                        'group flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-line/70 bg-paper/40 px-3 py-2.5 transition hover:border-accent/40 hover:bg-accent-soft/20',
                        item.done ? '' : 'cursor-grab active:cursor-grabbing',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                          item.done
                            ? 'border-accent bg-accent text-on-accent'
                            : 'border-line text-transparent',
                        ].join(' ')}
                      >
                        <CheckIcon className="h-3.5 w-3.5" />
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span
                            className={`wrap-anywhere min-w-0 flex-1 text-sm font-medium ${
                              item.done ? 'text-muted' : 'text-ink'
                            }`}
                          >
                            {item.lesson.title}
                          </span>
                          {moved && (
                            <span className="shrink-0 rounded-lg bg-accent-soft px-1.5 py-0.5 text-[9px] tracking-wide text-accent">
                              перенесён
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted">
                          {item.courseTitle} · {item.moduleTitle}
                        </span>
                      </span>

                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted">
                        <ClockIcon className="h-3 w-3" />
                        {item.lesson.estimated_minutes} мин
                      </span>
                      <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted/50 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                    </a>

                    {!item.done && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuKey(menuOpen ? null : itemKey);
                          setMenuDate(selected.iso);
                        }}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        aria-label={`Перенести урок «${item.lesson.title}»`}
                        title="Перенести на другой день"
                        className="flex w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted transition hover:border-accent/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        ⋯
                      </button>
                    )}
                    {moved && (
                      <button
                        type="button"
                        onClick={() => onResetLesson(item.courseId, item.key)}
                        aria-label={`Вернуть урок «${item.lesson.title}» в авто-план`}
                        title="Вернуть в авто-план"
                        className="flex w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted transition hover:border-accent/40 hover:text-ink"
                      >
                        ↺
                      </button>
                    )}
                  </div>

                  {menuOpen && (
                    <div
                      role="menu"
                      aria-label={`Перенести урок «${item.lesson.title}»`}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          setMenuKey(null);
                        }
                      }}
                      className="mt-1.5 rounded-xl border border-line bg-surface p-3"
                    >
                      <p className="text-[11px] text-muted">Перенести на день</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[1, 2, 3, 7].map((offset) => {
                          const date = addDays(selected.date, offset);
                          const iso = dateKey(date);
                          return (
                            <button
                              key={offset}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onMoveLesson(item.courseId, item.key, iso);
                                setSelectedIso(iso);
                                setMenuKey(null);
                              }}
                              className="min-h-10 rounded-lg border border-line bg-paper/50 px-2.5 py-1.5 text-xs text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                            >
                              {offset === 1 ? 'Завтра' : `Через ${offset} дн.`} ·{' '}
                              {date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex flex-wrap items-end gap-2">
                        <label className="text-[11px] text-muted">
                          Другая дата
                          <input
                            type="date"
                            value={menuDate}
                            min={todayIso}
                            onChange={(event) => setMenuDate(event.target.value)}
                            className="mt-1 block min-h-10 rounded-lg border border-line bg-paper px-2 py-1.5 text-xs text-ink"
                          />
                        </label>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={!menuDate || menuDate < todayIso}
                          onClick={() => {
                            onMoveLesson(item.courseId, item.key, menuDate);
                            setSelectedIso(menuDate);
                            setMenuKey(null);
                          }}
                          className="min-h-10 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Перенести
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {moved && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onResetLesson(item.courseId, item.key);
                              setMenuKey(null);
                            }}
                            className="min-h-10 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink transition hover:border-accent/40"
                          >
                            Отменить перенос
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setMenuKey(null)}
                          className="min-h-10 rounded-lg px-2 py-1.5 text-xs text-muted transition hover:text-ink"
                        >
                          Закрыть меню
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {selected.lessons.length > 0 && (
          <div className="mt-auto pt-4">
            <div className="flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
              <span>Выполнено за день</span>
              <span>
                {doneToday} из {selected.lessons.length}
              </span>
            </div>
            <ProgressBar percent={dayPercent} className="mt-2" />
          </div>
        )}
        </div>
      </div>
    </section>
  );
}
