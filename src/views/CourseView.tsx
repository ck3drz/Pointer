import { useState } from 'react';
import type { Course, CourseProgress, CourseTerm } from '../types';
import type { NoteItem } from '../lib/notes';
import {
  courseStats,
  flattenCourse,
  formatMinutes,
  lessonKey,
  moduleStats,
  nextLesson,
} from '../lib/plan';
import { TYPE_LABEL, TYPE_STYLE } from '../lib/lessonTypes';
import { courseToJson, courseToMarkdown, safeFileName } from '../lib/export';
import { downloadText } from '../lib/download';
import { coursePrintHref, lessonHref } from '../lib/routes';
import { plural } from '../lib/text';
import type { OnboardingState } from '../lib/onboarding';
import { DEMO_COURSE_ID } from '../data/demo';
import { Markdown } from '../components/Markdown';
import { NotesDrawer } from '../components/NotesDrawer';
import { ProgressRing } from '../components/Progress';
import { TermPanel } from '../components/TermPanel';
import { OnboardingChecklist } from '../components/OnboardingChecklist';
import { DemoNotice } from '../components/DemoNotice';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  CodeIcon,
  DownloadIcon,
  LessonTypeIcon,
  PencilIcon,
  PrinterIcon,
  TrashIcon,
} from '../components/Icons';

interface CourseViewProps {
  course: Course;
  progress?: CourseProgress;
  onCourseNoteChange: (note: string) => void;
  onCourseNoteItemsChange: (items: NoteItem[]) => void;
  onAddBlock: (title: string, content: string) => void;
  onDeleteBlock: (blockId: string) => void;
  term?: CourseTerm;
  onTermChange: (term: CourseTerm | null) => void;
  onboarding?: OnboardingState;
  onSkipOnboarding: () => void;
  onDismissNoteHint: () => void;
  onDismissNoteConfirmation: () => void;
  showImportResult?: boolean;
  onDismissImportResult?: () => void;
  onResetDemo?: () => void;
}

export function CourseView({
  course,
  progress,
  onCourseNoteChange,
  onCourseNoteItemsChange,
  onAddBlock,
  onDeleteBlock,
  term,
  onTermChange,
  onboarding,
  onSkipOnboarding,
  onDismissNoteHint,
  onDismissNoteConfirmation,
  showImportResult = false,
  onDismissImportResult,
  onResetDemo,
}: CourseViewProps) {
  const stats = courseStats(course, progress);
  const next = nextLesson(course, progress);
  const blocks = progress?.blocks ?? [];
  const firstLesson = flattenCourse(course)[0];
  const firstLessonHref = firstLesson
    ? lessonHref(course.id, firstLesson.moduleIndex, firstLesson.lessonIndex)
    : undefined;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const onboardingActive = onboarding?.status === 'in_progress';
  const isDemo = course.source === 'demo' || course.id === DEMO_COURSE_ID;
  const minutesTotal = stats.minutesTotal;
  const lessonsTotal = stats.total;
  const modulesTotal = course.modules.length;

  function exportJson() {
    downloadText(`${safeFileName(course.title)}.course.json`, courseToJson(course), 'application/json');
  }

  function exportMarkdown() {
    downloadText(`${safeFileName(course.title)}.md`, courseToMarkdown(course, progress), 'text/markdown');
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href="#/"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink lg:hidden"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          Все курсы
        </a>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="ml-auto inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/40 hover:bg-accent-soft/50"
        >
          <PencilIcon className="h-3.5 w-3.5 text-muted" />
          Заметки и блоки
          {blocks.length > 0 && (
            <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] tabular-nums text-accent">
              {blocks.length}
            </span>
          )}
        </button>
      </div>

      {isDemo && (
        <div className="mt-5 max-w-2xl">
          <DemoNotice onReset={onResetDemo} />
        </div>
      )}

      {showImportResult && (
        <section
          aria-label="Курс импортирован"
          className="mt-5 rounded-xl border border-accent/30 bg-accent-soft/35 p-4 sm:p-5"
        >
          <h2 className="font-display text-lg leading-snug text-ink">Курс импортирован</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {lessonsTotal} {plural(lessonsTotal, ['урок', 'урока', 'уроков'])} · {modulesTotal}{' '}
            {plural(modulesTotal, ['модуль', 'модуля', 'модулей'])} ·{' '}
            {formatMinutes(minutesTotal)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {firstLessonHref && (
              <a
                href={firstLessonHref}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                Открыть первый урок
                <ArrowRightIcon className="h-4 w-4" />
              </a>
            )}
            {onDismissImportResult && (
              <button
                type="button"
                onClick={onDismissImportResult}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/40"
              >
                Посмотреть курс
              </button>
            )}
          </div>
        </section>
      )}

      <header className="mt-5">
        <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted">
          <span className="rounded-lg border border-line px-2.5 py-1">
            {course.source === 'demo' ? 'Демо-курс' : 'Импортированный курс'}
          </span>
          <span>Course Blueprint v1</span>
        </div>

        <h1 className="wrap-anywhere mt-4 max-w-3xl font-display text-[2.4rem] leading-[1.08] tracking-tight sm:text-5xl">
          {course.title}
        </h1>

        {course.goal && (
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">{course.goal}</p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
          {course.audience && <span>Кому: {course.audience}</span>}
          {course.duration && <span>Срок: {course.duration}</span>}
          <span>
            {stats.total} {stats.total === 1 ? 'урок' : 'уроков'} · {formatMinutes(stats.minutesTotal)}
          </span>
        </div>

        <div className="mt-5 max-w-xl">
          <TermPanel course={course} progress={progress} term={term} onChange={onTermChange} />
        </div>

        <div className="mt-5 flex items-center gap-4 rounded-xl border border-line bg-surface p-4 xl:hidden">
          <ProgressRing percent={stats.percent} size={64} stroke={5} />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] text-muted">Следующий шаг</p>
            <p className="truncate text-sm font-medium">
              {next ? next.lesson.title : 'Курс пройден целиком'}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {next
                ? `${TYPE_LABEL[next.lesson.type]} · ${formatMinutes(next.lesson.estimated_minutes)}`
                : `${stats.done} из ${stats.total} уроков`}
            </p>
          </div>
          {next && (
            <a
              href={lessonHref(course.id, next.moduleIndex, next.lessonIndex)}
              className="shrink-0 rounded-full bg-accent px-3 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong"
            >
              Открыть
            </a>
          )}
        </div>
      </header>

      <div className="mt-8 grid grid-cols-1 items-start gap-10 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          {onboarding && onboardingActive && (
            <div className="mb-8">
              <OnboardingChecklist
                state={onboarding}
                onSkip={onSkipOnboarding}
                firstLessonHref={firstLessonHref}
              />
            </div>
          )}
          {course.modules.map((module, moduleIndex) => {
            const moduleProgress = moduleStats(course, moduleIndex, progress);
            return (
              <section
                key={`${module.title}-${moduleIndex}`}
                id={`module-${moduleIndex}`}
                className="mt-10 scroll-mt-24 first:mt-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[10px] text-muted">
                      Модуль {moduleIndex + 1}
                    </p>
                    <h2 className="wrap-anywhere mt-1 font-display text-2xl leading-tight tracking-tight">
                      {module.title}
                    </h2>
                    {module.description && (
                      <p className="wrap-anywhere mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
                        {module.description}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-muted">
                    {moduleProgress.done}/{moduleProgress.total}
                  </span>
                </div>

                <ul className="mt-4 space-y-2">
                  {module.lessons.map((lesson, lessonIndex) => {
                    const key = lessonKey(moduleIndex, lessonIndex);
                    const done = Boolean(progress?.done[key]);
                    return (
                      <li key={key}>
                        <a
                          href={lessonHref(course.id, moduleIndex, lessonIndex)}
                          className="group flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 transition hover:border-accent/40 hover:bg-accent-soft/20"
                        >
                          <span
                            className={[
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[10px] tabular-nums',
                              done
                                ? 'border-accent bg-accent text-on-accent'
                                : 'border-line text-muted',
                            ].join(' ')}
                          >
                            {done ? (
                              <CheckIcon className="h-3.5 w-3.5" />
                            ) : (
                              `${moduleIndex + 1}.${lessonIndex + 1}`
                            )}
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${TYPE_STYLE[lesson.type]}`}
                              >
                                <LessonTypeIcon type={lesson.type} className="h-3 w-3" />
                                {TYPE_LABEL[lesson.type]}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                                <ClockIcon className="h-3 w-3" />
                                {formatMinutes(lesson.estimated_minutes)}
                              </span>
                            </span>
                            <span
                              className={`wrap-anywhere mt-1 block font-display text-[1.05rem] leading-snug ${
                                done ? 'text-muted' : 'text-ink'
                              }`}
                            >
                              {lesson.title}
                            </span>
                          </span>

                          <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted/50 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {blocks.length > 0 && (
            <section className="mt-12 border-t border-line pt-8">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] text-muted">Добавлено вами</p>
                  <h2 className="mt-1 font-display text-2xl tracking-tight">Мои блоки</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  + Добавить
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {blocks.map((block) => (
                  <article
                    key={block.id}
                    className="rounded-xl border border-line bg-surface p-4 sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-lg leading-snug">{block.title}</h3>
                      <button
                        type="button"
                        onClick={() => onDeleteBlock(block.id)}
                        aria-label={`Удалить блок «${block.title}»`}
                        className="rounded-full p-1.5 text-muted/70 transition hover:bg-danger/10 hover:text-danger"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2">
                      <Markdown source={block.content} />
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6">
          <div className="rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center gap-4">
              <ProgressRing percent={stats.percent} size={88} stroke={6} />
              <div className="text-xs leading-relaxed text-muted">
                <p className="font-medium text-ink">
                  {stats.done} из {stats.total}
                </p>
                <p>уроков пройдено</p>
                <p className="mt-1">{formatMinutes(stats.minutesLeft)} осталось</p>
              </div>
            </div>

            {next ? (
              <div className="mt-4 rounded-xl border border-line/70 bg-paper/60 p-3">
                <p className="text-[10px] text-muted">Следующий шаг</p>
                <p className="wrap-anywhere mt-1.5 text-sm font-medium leading-snug">{next.lesson.title}</p>
                <p className="mt-1 text-[11px] text-muted">
                  {TYPE_LABEL[next.lesson.type]} · {formatMinutes(next.lesson.estimated_minutes)}
                </p>
                <a
                  href={lessonHref(course.id, next.moduleIndex, next.lessonIndex)}
                  className="mt-3 block w-full rounded-full bg-accent px-3 py-2 text-center text-xs font-medium text-on-accent transition hover:bg-accent-strong"
                >
                  Открыть урок
                </a>
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-accent-soft p-3 text-xs leading-relaxed text-accent">
                Курс пройден целиком. Можно выгрузить его в Markdown или вернуться к заметкам.
              </p>
            )}
          </div>

          <nav className="rounded-xl border border-line bg-surface p-5" aria-label="Модули курса">
            <p className="text-[10px] text-muted">Модули</p>
            <ol className="mt-3 space-y-2">
              {course.modules.map((module, moduleIndex) => {
                const moduleProgress = moduleStats(course, moduleIndex, progress);
                return (
                  <li key={`${module.title}-${moduleIndex}`}>
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .getElementById(`module-${moduleIndex}`)
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }
                      className="group flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-paper"
                    >
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line text-[10px] tabular-nums text-muted">
                        {moduleIndex + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs leading-snug text-ink/80 group-hover:text-ink">
                          {module.title}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-muted">
                          {moduleProgress.done}/{moduleProgress.total}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="rounded-xl border border-line bg-surface p-5">
            <p className="text-[10px] text-muted">Экспорт</p>
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={exportJson}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-paper/50 px-3 py-2 text-xs transition hover:border-accent/40 hover:bg-accent-soft/50"
              >
                <span className="inline-flex items-center gap-2">
                  <CodeIcon className="h-4 w-4 text-muted" />
                  JSON
                  <span className="text-[10px] text-muted">.course.json</span>
                </span>
                <DownloadIcon className="h-3.5 w-3.5 text-muted" />
              </button>
              <button
                type="button"
                onClick={exportMarkdown}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-paper/50 px-3 py-2 text-xs transition hover:border-accent/40 hover:bg-accent-soft/50"
              >
                <span className="inline-flex items-center gap-2">
                  <CodeIcon className="h-4 w-4 text-muted" />
                  Markdown
                  <span className="text-[10px] text-muted">.md</span>
                </span>
                <DownloadIcon className="h-3.5 w-3.5 text-muted" />
              </button>
              <a
                href={coursePrintHref(course.id)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-paper/50 px-3 py-2 text-xs transition hover:border-accent/40 hover:bg-accent-soft/50"
              >
                <span className="inline-flex items-center gap-2">
                  <PrinterIcon className="h-4 w-4 text-muted" />
                  Печать материалов
                </span>
                <ArrowRightIcon className="h-3.5 w-3.5 text-muted" />
              </a>
            </div>
          </div>
        </aside>
      </div>

      <NotesDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        courseTitle={course.title}
        note={progress?.courseNote ?? ''}
        noteItems={progress?.courseNoteItems ?? []}
        blocks={blocks}
        onNoteChange={onCourseNoteChange}
        onNoteItemsChange={onCourseNoteItemsChange}
        onAddBlock={onAddBlock}
        onDeleteBlock={onDeleteBlock}
        showNoteHint={Boolean(
          onboardingActive &&
            onboarding &&
            !onboarding.steps['add-note'] &&
            !onboarding.noteHintDismissed,
        )}
        showNoteSaved={Boolean(
          onboardingActive &&
            onboarding &&
            onboarding.steps['add-note'] &&
            !onboarding.noteConfirmationDismissed,
        )}
        onDismissNoteHint={onDismissNoteHint}
        onDismissNoteSaved={onDismissNoteConfirmation}
      />
    </div>
  );
}
