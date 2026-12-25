import { useEffect, useState } from 'react';
import type { Course, CourseProgress, Lesson } from '../types';
import { courseHref, lessonHref } from '../lib/routes';
import { TYPE_LABEL } from '../lib/lessonTypes';
import { formatMinutes, lessonKey } from '../lib/plan';
import { coursePrintNotes, hasPrintExtras, lessonPrintNotes } from '../lib/print';
import { plural } from '../lib/text';
import { Markdown } from '../components/Markdown';
import { ArrowLeftIcon, PrinterIcon } from '../components/Icons';

interface PrintViewProps {
  course: Course;
  progress?: CourseProgress;
  moduleIndex?: number;
  lessonIndex?: number;
}

function NotesBlock({ title, notes }: { title: string; notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <aside className="print-notes mt-4 rounded-lg border border-line p-3">
      <p className="text-[11px] font-medium text-muted">{title}</p>
      <div className="mt-2 space-y-2">
        {notes.map((note, index) => (
          <p key={index} className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
            {note}
          </p>
        ))}
      </div>
    </aside>
  );
}

function LessonResources({ lesson }: { lesson: Lesson }) {
  if (lesson.resources.length === 0) return null;
  return (
    <div className="print-resources mt-4">
      <p className="text-[11px] font-medium text-muted">Материалы для углубления</p>
      <ul className="mt-2 space-y-1.5 text-sm">
        {lesson.resources.map((resource) => (
          <li key={`${resource.url}-${resource.title}`}>
            <a
              href={resource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline"
            >
              {resource.title}
            </a>
            <span className="print-url mt-0.5 block text-xs text-muted">{resource.url}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LessonBody({ lesson, notes }: { lesson: Lesson; notes: string[] }) {
  return (
    <>
      {lesson.content.trim() ? (
        <Markdown source={lesson.content} className="mt-3" />
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-muted">Материал урока пока не заполнен.</p>
      )}
      <LessonResources lesson={lesson} />
      <NotesBlock title="Мои заметки" notes={notes} />
    </>
  );
}

function LessonPrintBlock({
  lesson,
  moduleIndex,
  lessonIndex,
  progress,
  includeExtras,
}: {
  lesson: Lesson;
  moduleIndex: number;
  lessonIndex: number;
  progress?: CourseProgress;
  includeExtras: boolean;
}) {
  const notes = includeExtras
    ? lessonPrintNotes(progress, lessonKey(moduleIndex, lessonIndex))
    : [];
  return (
    <section className="print-lesson mt-7 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div className="print-lesson-heading">
        <p className="text-[10px] text-muted">
          {TYPE_LABEL[lesson.type]} · {formatMinutes(lesson.estimated_minutes)}
        </p>
        <h3 className="mt-1 font-display text-xl leading-snug text-ink">
          {moduleIndex + 1}.{lessonIndex + 1} {lesson.title}
        </h3>
        {lesson.skills && lesson.skills.length > 0 && (
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Навыки: {lesson.skills.join('; ')}
          </p>
        )}
      </div>
      <LessonBody lesson={lesson} notes={notes} />
    </section>
  );
}

function CoursePrint({
  course,
  progress,
  includeExtras,
}: {
  course: Course;
  progress?: CourseProgress;
  includeExtras: boolean;
}) {
  const totalLessons = course.modules.reduce((sum, module) => sum + module.lessons.length, 0);
  const courseNotes = includeExtras ? coursePrintNotes(progress) : [];
  const blocks = includeExtras ? progress?.blocks ?? [] : [];

  return (
    <>
      <header className="print-course-head">
        <p className="text-[10px] text-muted">
          Курс · {course.modules.length}{' '}
          {plural(course.modules.length, ['модуль', 'модуля', 'модулей'])} · {totalLessons}{' '}
          {plural(totalLessons, ['урок', 'урока', 'уроков'])}
        </p>
        <h1 className="mt-2 font-display text-3xl leading-tight text-ink sm:text-4xl">
          {course.title}
        </h1>
        {course.goal && (
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">{course.goal}</p>
        )}
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
          {course.audience && <span>Кому: {course.audience}</span>}
          {course.duration && <span>Срок: {course.duration}</span>}
        </div>
      </header>

      {course.modules.map((module, moduleIndex) => (
        <section key={`${module.title}-${moduleIndex}`} className="print-module mt-8">
          <h2 className="font-display text-2xl leading-snug text-ink">
            {moduleIndex + 1}. {module.title}
          </h2>
          {module.description && (
            <p className="mt-2 text-sm leading-relaxed text-muted">{module.description}</p>
          )}
          {module.lessons.map((lesson, lessonIndex) => (
            <LessonPrintBlock
              key={`${moduleIndex}.${lessonIndex}`}
              lesson={lesson}
              moduleIndex={moduleIndex}
              lessonIndex={lessonIndex}
              progress={progress}
              includeExtras={includeExtras}
            />
          ))}
        </section>
      ))}

      {(courseNotes.length > 0 || blocks.length > 0) && (
        <section className="print-extras mt-9 border-t border-line pt-6">
          <h2 className="font-display text-2xl leading-snug text-ink">Мои заметки и блоки</h2>
          {courseNotes.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-ink">Заметки к курсу</h3>
              <div className="mt-2 space-y-2">
                {courseNotes.map((note, index) => (
                  <p key={index} className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                    {note}
                  </p>
                ))}
              </div>
            </div>
          )}
          {blocks.length > 0 && (
            <div className="mt-5 space-y-5">
              {blocks.map((block) => (
                <div key={block.id} className="print-block">
                  <h3 className="font-display text-lg leading-snug text-ink">{block.title}</h3>
                  <Markdown source={block.content} className="mt-2" />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

function LessonSinglePrint({
  course,
  moduleTitle,
  moduleIndex,
  lessonIndex,
  lesson,
  progress,
  includeExtras,
}: {
  course: Course;
  moduleTitle: string;
  moduleIndex: number;
  lessonIndex: number;
  lesson: Lesson;
  progress?: CourseProgress;
  includeExtras: boolean;
}) {
  const notes = includeExtras
    ? lessonPrintNotes(progress, lessonKey(moduleIndex, lessonIndex))
    : [];
  return (
    <article className="print-lesson-standalone">
      <p className="text-[10px] text-muted">{course.title}</p>
      <p className="mt-2 text-xs text-muted">
        Модуль {moduleIndex + 1} · {moduleTitle}
      </p>
      <h1 className="mt-2 font-display text-3xl leading-tight text-ink sm:text-4xl">
        {lesson.title}
      </h1>
      <p className="mt-3 text-xs text-muted">
        {TYPE_LABEL[lesson.type]} · {formatMinutes(lesson.estimated_minutes)}
      </p>
      {lesson.skills && lesson.skills.length > 0 && (
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Навыки: {lesson.skills.join('; ')}
        </p>
      )}
      <div className="mt-6 border-t border-line pt-5">
        <LessonBody lesson={lesson} notes={notes} />
      </div>
    </article>
  );
}

export function PrintView({ course, progress, moduleIndex, lessonIndex }: PrintViewProps) {
  const hasLessonSelection = moduleIndex !== undefined && lessonIndex !== undefined;
  const selectedModule = moduleIndex !== undefined ? course.modules[moduleIndex] : undefined;
  const selectedLesson =
    selectedModule && lessonIndex !== undefined ? selectedModule.lessons[lessonIndex] : undefined;
  const isLessonPrint = hasLessonSelection && Boolean(selectedLesson);
  const [includeExtras, setIncludeExtras] = useState(false);
  const extrasAvailable =
    isLessonPrint && moduleIndex !== undefined && lessonIndex !== undefined
      ? lessonPrintNotes(progress, lessonKey(moduleIndex, lessonIndex)).length > 0
      : hasPrintExtras(course, progress);

  useEffect(() => {
    const previous = document.title;
    document.title =
      isLessonPrint && selectedLesson
        ? `${selectedLesson.title} — ${course.title}`
        : `${course.title} — печать`;
    return () => {
      document.title = previous;
    };
  }, [course.title, isLessonPrint, selectedLesson]);

  if (hasLessonSelection && (!selectedModule || !selectedLesson)) {
    return (
      <section className="mx-auto max-w-xl px-5 py-20 text-center">
        <h1 className="font-display text-2xl">Урок не найден</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Возможно, курс изменился или был удалён.
        </p>
        <a
          href={courseHref(course.id)}
          className="mt-5 inline-flex rounded-lg border border-line px-4 py-2 text-sm text-ink transition hover:border-accent/50"
        >
          К курсу
        </a>
      </section>
    );
  }

  let backHref = courseHref(course.id);
  if (isLessonPrint && moduleIndex !== undefined && lessonIndex !== undefined) {
    backHref = lessonHref(course.id, moduleIndex, lessonIndex);
  }

  return (
    <div className="print-page min-h-screen bg-paper text-ink">
      <div className="print-toolbar border-b border-line bg-surface">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <a
            href={backHref}
            className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            {isLessonPrint ? 'К уроку' : 'К курсу'}
          </a>
          <div className="flex flex-wrap items-center gap-3">
            {extrasAvailable && (
              <label className="inline-flex items-center gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={includeExtras}
                  onChange={(event) => setIncludeExtras(event.target.checked)}
                  className="h-4 w-4 rounded border-line accent-[var(--color-accent)]"
                />
                {isLessonPrint ? 'Добавить заметки к уроку' : 'Добавить заметки и мои блоки'}
              </label>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
            >
              <PrinterIcon className="h-4 w-4" />
              Печать
            </button>
          </div>
        </div>
      </div>

      <div className="print-sheet mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
        {isLessonPrint && selectedModule && selectedLesson && moduleIndex !== undefined && lessonIndex !== undefined ? (
          <LessonSinglePrint
            course={course}
            moduleTitle={selectedModule.title}
            moduleIndex={moduleIndex}
            lessonIndex={lessonIndex}
            lesson={selectedLesson}
            progress={progress}
            includeExtras={includeExtras}
          />
        ) : (
          <CoursePrint course={course} progress={progress} includeExtras={includeExtras} />
        )}
      </div>
    </div>
  );
}
