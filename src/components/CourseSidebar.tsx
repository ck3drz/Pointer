import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Course, CourseProgress } from '../types';
import type { AuthUser } from '../lib/auth';
import type { CloudSyncStatus } from '../lib/useCloudSync';
import { isDone, lessonKey, moduleStats } from '../lib/plan';
import { lessonHref } from '../lib/routes';
import { TYPE_LABEL, TYPE_TINT } from '../lib/lessonTypes';
import { Logo } from './Logo';
import { CloudStatus } from './CloudStatus';
import { BookIcon, CheckIcon, CodeIcon, SparkIcon } from './Icons';

interface CourseSidebarProps {
  courseTitle: string;
  course?: Course;
  progress?: CourseProgress;
  current?: { moduleIndex: number; lessonIndex: number };
  collapsed: boolean;
  onToggle: () => void;
  user?: AuthUser | null;
  authEnabled?: boolean;
  syncStatus?: CloudSyncStatus;
  syncError?: string | null;
  syncLastSyncedAt?: number | null;
  lastLocalSavedAt?: number | null;
  localSaveError?: string | null;
  syncPending?: boolean;
  onRetrySync?: () => void;
  onDownloadBackup?: () => void;
  offline?: boolean;
  syncTraining?: boolean;
  onInspectSync?: () => void;
}

function ChevronIcon({ className, direction }: { className?: string; direction: 'down' | 'left' | 'right' }) {
  const rotate = direction === 'down' ? 'rotate(0deg)' : direction === 'left' ? 'rotate(90deg)' : 'rotate(-90deg)';
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ transform: rotate }}
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function SideLink({
  href,
  active = false,
  children,
  icon,
}: {
  href: string;
  active?: boolean;
  children: ReactNode;
  icon: ReactNode;
}) {
  return (
    <a
      href={href}
      className={[
        'flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors',
        active ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-paper hover:text-ink',
      ].join(' ')}
    >
      <span className={active ? 'text-accent' : 'text-muted'}>{icon}</span>
      {children}
    </a>
  );
}

export function CourseOutline({
  course,
  progress,
  current,
}: {
  course: Course;
  progress?: CourseProgress;
  current?: { moduleIndex: number; lessonIndex: number };
}) {
  const currentRef = useRef<HTMLAnchorElement | null>(null);
  const currentModule = current?.moduleIndex;
  const currentLesson = current?.lessonIndex;
  const [closedModules, setClosedModules] = useState<Record<number, boolean>>(() => {
    if (currentModule === undefined) return {};
    const initial: Record<number, boolean> = {};
    course.modules.forEach((_, index) => {
      if (index !== currentModule) initial[index] = true;
    });
    return initial;
  });

  useEffect(() => {
    if (currentModule === undefined) return;
    setClosedModules((prev) => (prev[currentModule] ? { ...prev, [currentModule]: false } : prev));
  }, [currentModule]);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, [currentModule, currentLesson]);

  function toggleModule(moduleIndex: number) {
    setClosedModules((prev) => ({ ...prev, [moduleIndex]: !prev[moduleIndex] }));
  }

  function showAllModules() {
    setClosedModules({});
  }

  function showCurrentModuleOnly() {
    if (currentModule === undefined) return;
    const next: Record<number, boolean> = {};
    course.modules.forEach((_, index) => {
      if (index !== currentModule) next[index] = true;
    });
    setClosedModules(next);
  }

  const onlyCurrentOpen =
    currentModule !== undefined &&
    course.modules.every((_, index) =>
      index === currentModule ? !closedModules[index] : Boolean(closedModules[index]),
    );

  return (
    <nav aria-label="Оглавление курса" className="mt-3">
      {currentModule !== undefined && (
        <div className="mb-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={showAllModules}
            aria-pressed={!onlyCurrentOpen}
            className={[
              'inline-flex min-h-9 items-center rounded-lg px-2 py-1 text-[11px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
              !onlyCurrentOpen ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-paper hover:text-ink',
            ].join(' ')}
          >
            Все модули
          </button>
          <button
            type="button"
            onClick={showCurrentModuleOnly}
            aria-pressed={onlyCurrentOpen}
            className={[
              'inline-flex min-h-9 items-center rounded-lg px-2 py-1 text-[11px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
              onlyCurrentOpen ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-paper hover:text-ink',
            ].join(' ')}
          >
            Текущий модуль
          </button>
        </div>
      )}
      <ol className="space-y-4">
        {course.modules.map((module, moduleIndex) => {
          const stats = moduleStats(course, moduleIndex, progress);
          const closed = Boolean(closedModules[moduleIndex]);
          return (
            <li key={moduleIndex}>
              <button
                type="button"
                onClick={() => toggleModule(moduleIndex)}
                aria-expanded={!closed}
                className="flex min-h-11 w-full items-baseline justify-between gap-2 rounded-md px-1 py-1 text-left text-sm transition-colors hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <span className="min-w-0 font-medium text-ink">
                  <span className="mr-1.5 text-xs tabular-nums text-subtle">
                    {String(moduleIndex + 1).padStart(2, '0')}
                  </span>
                  {module.title}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-subtle">
                  {stats.done}/{stats.total}
                  <ChevronIcon className="h-3.5 w-3.5" direction={closed ? 'right' : 'down'} />
                </span>
              </button>
              {!closed && (
                <ol className="ml-2 mt-2 space-y-0.5 border-l border-line pl-3">
                  {module.lessons.map((lesson, lessonIndex) => {
                    const done = isDone(progress, lessonKey(moduleIndex, lessonIndex));
                    const active = currentModule === moduleIndex && currentLesson === lessonIndex;
                    return (
                      <li key={lessonIndex}>
                        <a
                          ref={active ? currentRef : undefined}
                          href={lessonHref(course.id, moduleIndex, lessonIndex)}
                          aria-current={active ? 'step' : undefined}
                          className={[
                            'flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] leading-snug transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                            TYPE_TINT[lesson.type],
                            active
                              ? 'bg-accent-soft font-medium text-ink ring-1 ring-accent'
                              : done
                                ? 'text-muted hover:ring-1 hover:ring-line'
                                : 'text-ink hover:ring-1 hover:ring-line',
                          ].join(' ')}
                        >
                          <span
                            className={[
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] tabular-nums leading-none',
                              done
                                ? 'border-accent bg-accent text-on-accent'
                                : 'border-subtle text-subtle',
                            ].join(' ')}
                            aria-hidden="true"
                          >
                            {done ? (
                              <CheckIcon className="h-2.5 w-2.5" />
                            ) : (
                              `${moduleIndex + 1}.${lessonIndex + 1}`
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="wrap-anywhere block">{lesson.title}</span>
                            <span className="block text-[11px] text-subtle">
                              {TYPE_LABEL[lesson.type]} · {lesson.estimated_minutes} мин
                            </span>
                          </span>
                          <span
                            className={`shrink-0 text-[10px] ${
                              active ? 'font-medium text-accent' : done ? 'text-subtle' : 'text-muted'
                            }`}
                          >
                            {active ? 'Сейчас' : done ? 'Пройдено' : 'Не пройдено'}
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function CourseSidebar({
  courseTitle,
  course,
  progress,
  current,
  collapsed,
  onToggle,
  user = null,
  authEnabled = false,
  syncStatus = 'idle',
  syncError = null,
  syncLastSyncedAt = null,
  lastLocalSavedAt = null,
  localSaveError = null,
  syncPending = false,
  onRetrySync,
  onDownloadBackup,
  offline = false,
  syncTraining = false,
  onInspectSync,
}: CourseSidebarProps) {
  if (collapsed) {
    return (
      <aside
        className="fixed inset-y-0 left-0 z-40 hidden w-16 flex-col items-center gap-5 overflow-hidden border-r border-line bg-paper/95 py-5 lg:flex"
        aria-label="Боковое меню свёрнуто"
      >
        <a href="#/" aria-label="поинтер — на главную">
          <Logo variant="mark" className="text-xl leading-none" />
        </a>
        <button
          type="button"
          onClick={onToggle}
          aria-label="Развернуть боковое меню"
          aria-expanded={false}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-paper hover:text-ink"
        >
          <ChevronIcon className="h-4 w-4" direction="right" />
        </button>
        <nav className="flex flex-col items-center gap-1" aria-label="Основная навигация">
          <a
            href="#/"
            aria-label="Главная"
            title="Главная"
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent"
          >
            <BookIcon className="h-4 w-4" />
          </a>
          <a
            href="#/format"
            aria-label="Формат"
            title="Формат"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <CodeIcon className="h-4 w-4" />
          </a>
          <a
            href="#/ai"
            aria-label="AI-режим"
            title="AI-режим"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <SparkIcon className="h-4 w-4" />
          </a>
        </nav>
        <p
          className="mt-2 max-h-64 overflow-hidden whitespace-nowrap text-sm text-ink [writing-mode:vertical-rl] rotate-180"
          title={courseTitle}
        >
          {courseTitle}
        </p>
      </aside>
    );
  }

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col overflow-hidden border-r border-line bg-paper/95 px-5 py-6 lg:flex">
      <div className="shrink-0">
        <div className="flex items-start justify-between gap-3">
          <a href="#/" className="flex items-center" aria-label="поинтер — на главную">
            <Logo />
          </a>
          <button
            type="button"
            onClick={onToggle}
            aria-label="Свернуть боковое меню"
            aria-expanded
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-paper hover:text-ink"
          >
            <ChevronIcon className="h-4 w-4" direction="left" />
          </button>
        </div>
        <p className="mt-2 text-[10px] text-muted">Личный курс</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4 pt-6">
        <nav className="space-y-1" aria-label="Основная навигация">
          <SideLink href="#/" active icon={<BookIcon className="h-4 w-4" />}>
            Главная
          </SideLink>
          <SideLink href="#/format" icon={<CodeIcon className="h-4 w-4" />}>
            Формат
          </SideLink>
          <SideLink href="#/ai" icon={<SparkIcon className="h-4 w-4" />}>
            AI-режим
          </SideLink>
          <SideLink href="#/help" active={false} icon={<BookIcon className="h-4 w-4" />}>
            Помощь
          </SideLink>
        </nav>

        <div className="mt-8 border-t border-line pt-6">
          <p className="text-[10px] text-muted">Открыт курс</p>
          <p className="mt-2 line-clamp-4 font-display text-[1.05rem] leading-snug text-ink">{courseTitle}</p>
          {course && <CourseOutline course={course} progress={progress} current={current} />}
        </div>

        <div className="mt-8 border-t border-line pt-4">
          <CloudStatus
            user={user}
            authEnabled={authEnabled}
            status={syncStatus}
            error={syncError}
            lastSyncedAt={syncLastSyncedAt}
            lastLocalSavedAt={lastLocalSavedAt}
            localStorageError={localSaveError}
            pendingChanges={syncPending}
            offline={offline}
            training={syncTraining}
            onInspect={onInspectSync}
            onRetry={onRetrySync}
            onDownloadBackup={onDownloadBackup}
            panelClassName="left-0 right-auto w-60 max-w-[calc(100vw-2rem)]"
          />
        </div>
      </div>
    </aside>
  );
}
