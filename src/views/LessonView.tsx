import { useEffect, useRef, useState } from 'react';
import type { Course, CourseProgress } from '../types';
import { courseStats, flattenCourse, formatMinutes, lessonKey } from '../lib/plan';
import { TYPE_LABEL, TYPE_STYLE } from '../lib/lessonTypes';
import { courseHref, lessonHref, lessonPrintHref } from '../lib/routes';
import type { OnboardingState } from '../lib/onboarding';
import { DEMO_COURSE_ID } from '../data/demo';
import { Markdown } from '../components/Markdown';
import { LessonMaterial } from '../components/LessonMaterial';
import { Quiz } from '../components/Quiz';
import { ProgressRing } from '../components/Progress';
import { LessonAssistant } from '../components/LessonAssistant';
import { CourseOutline } from '../components/CourseSidebar';
import { AnnotationLayer } from '../components/AnnotationLayer';
import { SparkIcon } from '../components/Icons';
import { annotationsForLesson, type TextAnnotation } from '../lib/annotations';
import { describeSelection, jumpToSelection } from '../lib/annotationDom';
import { extractLessonTaskSections } from '../lib/lessonContent';
import { consumePendingAiSelection, type AssistantSelection } from '../lib/assistant';
import { combinedNoteText, type NoteItem } from '../lib/notes';
import { NoteList } from '../components/NoteList';
import { assistantChatLessonKey, assistantChatStorageKey } from '../lib/assistantChat';
import { OnboardingChecklist } from '../components/OnboardingChecklist';
import { DemoNotice } from '../components/DemoNotice';
import type { LessonPatch } from '../lib/lessonMaterial';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  LessonTypeIcon,
  LinkIcon,
  PrinterIcon,
} from '../components/Icons';

interface LessonViewProps {
  course: Course;
  progress?: CourseProgress;
  moduleIndex: number;
  lessonIndex: number;
  onToggleDone: (key: string, done: boolean) => void;
  onNoteChange: (key: string, note: string) => void;
  onReadingPositionChange: (key: string, position: number) => void;
  onLessonNoteItemsChange: (key: string, items: NoteItem[]) => void;
  onAnnotationsChange: (key: string, next: TextAnnotation[]) => void;
  onQuizComplete: (key: string, result: { score: number; passed: boolean }) => void;
  onApplyLesson: (patch: LessonPatch) => void;
  onboarding?: OnboardingState;
  onSkipOnboarding: () => void;
  onDismissLessonHint: () => void;
  onDismissNoteHint: () => void;
  onDismissNoteConfirmation: () => void;
  chatOwnerId?: string | null;
  onResetDemo?: () => void;
  action?: string;
}

export function LessonView({
  course,
  progress,
  moduleIndex,
  lessonIndex,
  onToggleDone,
  onNoteChange,
  onReadingPositionChange,
  onLessonNoteItemsChange,
  onQuizComplete,
  onApplyLesson,
  onboarding,
  onSkipOnboarding,
  onDismissLessonHint,
  onDismissNoteHint,
  onDismissNoteConfirmation,
  onAnnotationsChange,
  chatOwnerId,
  onResetDemo,
  action,
}: LessonViewProps) {
  const module = course.modules[moduleIndex];
  const lesson = module?.lessons[lessonIndex];
  const key = lessonKey(moduleIndex, lessonIndex);
  const note = progress?.notes[key] ?? '';
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const initialNoteRef = useRef(note);
  const [noteSaved, setNoteSaved] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const proseWrapperRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const toggle = () => setAssistantOpen((open) => !open);
    window.addEventListener('assistant:toggle', toggle);
    return () => window.removeEventListener('assistant:toggle', toggle);
  }, []);
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('assistant:state', { detail: { open: assistantOpen } }),
    );
    return () => {
      if (assistantOpen) {
        window.dispatchEvent(new CustomEvent('assistant:state', { detail: { open: false } }));
      }
    };
  }, [assistantOpen]);
  useEffect(() => {
    if (action !== 'ask-ai') return;
    setAssistantOpen(true);
    const pending = consumePendingAiSelection();
    if (pending) setAssistantSelection(pending);
    const raw = window.location.hash.replace(/^#/, '');
    if (raw.includes('?')) {
      const clean = raw.split('?')[0];
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}#${clean}`,
      );
    }
  }, [action]);
  const [assistantSelection, setAssistantSelection] = useState<AssistantSelection | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  useEffect(() => {
    setAssistantSelection(null);
  }, [moduleIndex, lessonIndex]);
  useEffect(() => {
    if (!outlineOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOutlineOpen(false);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [outlineOpen]);
  useEffect(() => {
    if (note === initialNoteRef.current) return;
    setNoteSaved(false);
    const timer = window.setTimeout(() => setNoteSaved(true), 300);
    return () => window.clearTimeout(timer);
  }, [note]);
  useEffect(() => {
    if (!noteSaved) return;
    const timer = window.setTimeout(() => setNoteSaved(false), 2500);
    return () => window.clearTimeout(timer);
  }, [noteSaved]);
  useEffect(() => {
    const savedPosition = progress?.readingPositions?.[key] ?? 0;
    if (!savedPosition || savedPosition <= 0) return;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedPosition, behavior: 'auto' });
      });
    });
    return () => {
      window.cancelAnimationFrame(first);
      if (second) window.cancelAnimationFrame(second);
    };
    // Позицию восстанавливаем один раз при открытии урока.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    let timer = 0;
    let dirty = false;
    let lastPosition = window.scrollY;
    const flush = () => {
      if (!dirty) return;
      dirty = false;
      onReadingPositionChange(key, Math.round(lastPosition));
    };
    const onScroll = () => {
      lastPosition = window.scrollY;
      dirty = true;
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        flush();
      }, 400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      flush();
    };
  }, [key, onReadingPositionChange]);
  if (!module || !lesson) return null;

  const chatStorageKey = assistantChatStorageKey(chatOwnerId ?? null);
  const chatKey = assistantChatLessonKey(course.id, key);
  const done = Boolean(progress?.done[key]);
  const extraNotes = progress?.lessonNoteItems?.[key] ?? [];
  const assistantNotes = combinedNoteText(note, extraNotes);
  const stats = courseStats(course, progress);
  const lessons = flattenCourse(course);
  const position = lessons.findIndex((item) => item.key === key);
  const previous = position > 0 ? lessons[position - 1] : null;
  const next = position >= 0 && position < lessons.length - 1 ? lessons[position + 1] : null;
  const backHref = courseHref(course.id);
  const nextHref = next ? lessonHref(course.id, next.moduleIndex, next.lessonIndex) : null;
  const firstLessonHref = lessonHref(course.id, 0, 0);
  const onboardingActive = onboarding?.status === 'in_progress';
  const showLessonHint = Boolean(
    onboardingActive &&
      onboarding &&
      !onboarding.lessonHintDismissed &&
      !onboarding.steps['complete-lesson'] &&
      !done,
  );
  const showNoteHint = Boolean(
    onboardingActive &&
      onboarding &&
      !onboarding.steps['add-note'] &&
      onboarding.steps['complete-lesson'] &&
      !onboarding.noteHintDismissed,
  );
  const showNoteSaved = Boolean(
    onboardingActive &&
      onboarding &&
      onboarding.steps['add-note'] &&
      !onboarding.noteConfirmationDismissed,
  );
  const isDemo = course.source === 'demo' || course.id === DEMO_COURSE_ID;
  const primaryLabel = done
    ? next
      ? 'Дальше'
      : 'К курсу'
    : next
      ? 'Готово, дальше'
      : 'Готово, к курсу';

  function runPrimary() {
    if (!done) onToggleDone(key, true);
    window.location.hash = (nextHref ?? backHref).replace(/^#?/, '#');
  }

  function readWindowSelection(): AssistantSelection | null {
    const browserSelection = window.getSelection();
    const text = browserSelection?.toString().trim() ?? '';
    if (!text) return null;
    const root = proseWrapperRef.current?.querySelector<HTMLElement>('.course-prose');
    if (root && browserSelection && browserSelection.rangeCount > 0) {
      const info = describeSelection(root, browserSelection.getRangeAt(0));
      if (info) return info;
    }
    return { selectedText: text };
  }

  function jumpToProseSelection(selection: AssistantSelection) {
    const root = proseWrapperRef.current?.querySelector<HTMLElement>('.course-prose');
    if (!root) return;
    jumpToSelection(root, selection);
    const isNarrow = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 639px)').matches;
    if (isNarrow) setAssistantOpen(false);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.altKey) {
        event.preventDefault();
        if (!done) onToggleDone(key, true);
        window.location.hash = (nextHref ?? backHref).replace(/^#?/, '#');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done, key, nextHref, backHref, onToggleDone]);

  function dismissLessonHint() {
    onDismissLessonHint();
    primaryRef.current?.focus();
  }

  useEffect(() => {
    if (!showLessonHint) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismissLessonHint();
        primaryRef.current?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showLessonHint, onDismissLessonHint]);

  function dismissNoteHint() {
    onDismissNoteHint();
    noteRef.current?.focus();
  }

  useEffect(() => {
    if (!showNoteHint) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismissNoteHint();
        noteRef.current?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showNoteHint, onDismissNoteHint]);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          К курсу
        </a>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <a
            href={lessonPrintHref(course.id, moduleIndex, lessonIndex)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/40 hover:bg-accent-soft/50"
          >
            <PrinterIcon className="h-3.5 w-3.5 text-muted" />
            Печать
          </a>
          <span className="text-xs tabular-nums text-muted">
            Урок {position + 1} из {lessons.length}
          </span>
          <button
            type="button"
            onClick={() => setOutlineOpen(true)}
            aria-haspopup="dialog"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 lg:hidden"
          >
            Содержание
          </button>
        </div>
      </div>

      {isDemo && (
        <div className="mt-5 max-w-2xl">
          <DemoNotice onReset={onResetDemo} />
        </div>
      )}

      <header className="mt-7 max-w-3xl">
        <p className="text-[10px] text-muted">
          Модуль {moduleIndex + 1} · {module.title}
        </p>
        <h1 className="wrap-anywhere mt-2 break-words font-display text-[2.1rem] leading-[1.08] tracking-tight sm:text-4xl">
          {lesson.title}
        </h1>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${TYPE_STYLE[lesson.type]}`}
          >
            <LessonTypeIcon type={lesson.type} className="h-3.5 w-3.5" />
            {TYPE_LABEL[lesson.type]}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <ClockIcon className="h-3.5 w-3.5" />
            {formatMinutes(lesson.estimated_minutes)}
          </span>
          <button
            ref={primaryRef}
            type="button"
            onClick={runPrimary}
            title="Ctrl + Enter или ⌘ + Enter на macOS"
            aria-keyshortcuts="Control+Enter Meta+Enter"
            className="ml-1 inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            {done ? <ArrowRightIcon className="h-3.5 w-3.5" /> : <CheckIcon className="h-3.5 w-3.5" />}
            {primaryLabel}
          </button>
          {done && (
            <button
              type="button"
              onClick={() => onToggleDone(key, false)}
              className="text-xs text-muted underline-offset-4 transition hover:text-ink hover:underline"
            >
              Вернуть в работу
            </button>
          )}
          <button
            type="button"
            aria-expanded={assistantOpen}
            aria-label="Спросить AI по текущему уроку"
            title="Спросить AI по текущему уроку"
            onMouseDown={() => setAssistantSelection(readWindowSelection())}
            onClick={() => setAssistantOpen((value) => !value)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-xs text-muted transition hover:border-accent/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Спросить AI
          </button>
        </div>
      </header>

      {!assistantOpen && (
        <button
          type="button"
          onClick={() => setAssistantOpen(true)}
          aria-label="Спросить AI по текущему уроку"
          title="Спросить AI по текущему уроку"
          className="fixed right-0 top-1/2 z-30 hidden -translate-y-1/2 rounded-l-xl border border-r-0 border-line bg-surface p-2.5 text-accent shadow-sm transition hover:bg-accent-soft lg:block"
        >
          <SparkIcon className="h-4 w-4" />
        </button>
      )}

      {assistantOpen && (
        <LessonAssistant
          key={`${key}::${chatStorageKey}`}
          courseTitle={course.title}
          lesson={{ title: lesson.title, type: TYPE_LABEL[lesson.type], content: lesson.content }}
          selection={assistantSelection}
          notes={assistantNotes}
          chatStorageKey={chatStorageKey}
          chatKey={chatKey}
          onClose={() => setAssistantOpen(false)}
          onClearSelection={() => setAssistantSelection(null)}
          onJumpToSelection={jumpToProseSelection}
        />
      )}

      {showLessonHint && (
        <aside
          aria-label="Подсказка к уроку"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              dismissLessonHint();
            }
          }}
          className="mt-6 max-w-3xl rounded-xl border border-accent/25 bg-accent-soft/35 p-4 text-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-ink">Это страница урока</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Читайте материал, добавляйте заметки и отмечайте урок завершённым, когда будете
                готовы.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissLessonHint}
              aria-label="Закрыть подсказку"
              className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={dismissLessonHint}
            className="mt-2 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            Понятно
          </button>
        </aside>
      )}

      {done && (
        <section
          aria-label="Урок завершён"
          aria-live="polite"
          className="mt-6 max-w-3xl rounded-xl border border-accent/30 bg-accent-soft/35 p-4 sm:p-5"
        >
          <p className="font-display text-lg leading-snug text-ink">Урок завершён</p>
          <p className="mt-1 text-xs text-muted">
            Прогресс: {stats.done} из {stats.total}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {next ? (
              <>Следующий шаг: {next.lesson.title}</>
            ) : (
              'Это последний урок курса. Можно вернуться к содержанию и повторить материал.'
            )}
          </p>
          {next && (
            <a
              href={lessonHref(course.id, next.moduleIndex, next.lessonIndex)}
              className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              Открыть следующий урок
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </a>
          )}
        </section>
      )}

      {isDemo && done && (
        <section
          aria-label="Завершение демо"
          className="mt-6 max-w-3xl rounded-xl border border-accent/30 bg-accent-soft/35 p-4 sm:p-5"
        >
          <p className="font-display text-lg leading-snug text-ink">Вы попробовали основной сценарий</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Теперь создайте свой курс или импортируйте готовый план.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href="#/ai"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              Создать курс
            </a>
            <a
              href="#/import"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Импортировать JSON
            </a>
          </div>
        </section>
      )}

      <div className="mt-8 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0">
          {lesson.content.trim() && (
            <article className="rounded-xl border border-line bg-surface p-5 sm:p-7">
              {(() => {
                if (lesson.type !== 'exercise' && lesson.type !== 'project') return null;
                const sections = extractLessonTaskSections(lesson.content);
                if (!sections) return null;
                return (
                  <section
                    aria-label="Задание и критерии готовности"
                    className="mb-5 grid gap-3 rounded-xl border border-accent/25 bg-accent-soft/25 p-4 sm:grid-cols-2"
                  >
                    {sections.task && (
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wide text-accent">
                          Задание
                        </p>
                        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                          {sections.task}
                        </p>
                      </div>
                    )}
                    {sections.criteria.length > 0 && (
                      <div>
                        <p className="text-[11px] font-medium uppercase tracking-wide text-accent">
                          Критерии готовности
                        </p>
                        <ul className="mt-1.5 space-y-1.5 text-sm leading-relaxed text-ink">
                          {sections.criteria.map((criterion, index) => (
                            <li key={`${index}-${criterion}`} className="flex items-start gap-2">
                              <span aria-hidden="true" className="mt-0.5 text-accent">
                                ✓
                              </span>
                              <span>{criterion}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                );
              })()}
              <div ref={proseWrapperRef}>
                <Markdown source={lesson.content} />
              </div>
              <AnnotationLayer
                wrapperRef={proseWrapperRef}
                lessonKey={key}
                lessonTitle={lesson.title}
                annotations={annotationsForLesson(progress?.annotations, key)}
                onChange={(next) => onAnnotationsChange(key, next)}
                onAskAi={(selection) => {
                  setAssistantSelection(selection);
                  setAssistantOpen(true);
                }}
              />

              {lesson.resources.length > 0 && (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="text-[11px] text-muted">
                    Материалы для углубления
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {lesson.resources.map((resource) => (
                      <li key={`${resource.url}-${resource.title}`}>
                        <a
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper/70 px-3 py-1.5 text-xs text-ink transition hover:border-accent/50 hover:bg-accent-soft/60"
                        >
                          <LinkIcon className="h-3.5 w-3.5 text-muted" />
                          {resource.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          )}

          <LessonMaterial
            course={course}
            moduleIndex={moduleIndex}
            lessonIndex={lessonIndex}
            hasContent={Boolean(lesson.content.trim())}
            onApply={onApplyLesson}
          />

          {lesson.quiz && (
            <Quiz
              quiz={lesson.quiz}
              result={progress?.quiz?.[key]}
              onComplete={(result) => onQuizComplete(key, result)}
            />
          )}

          {lesson.type === 'quiz' && !lesson.quiz && (
            <div className="mt-4 rounded-xl border border-dashed border-line bg-surface/60 p-4 text-sm leading-relaxed text-muted">
              В этом уроке-тесте пока нет вопросов. Добавьте поле <code className="rounded bg-paper px-1 py-0.5 font-mono text-[12px]">quiz</code> в JSON курса.
            </div>
          )}

          <section className="mt-4 rounded-xl border border-line bg-surface p-5">
            {showNoteHint && (
              <aside
                aria-label="Подсказка по заметкам"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    dismissNoteHint();
                  }
                }}
                className="mb-4 rounded-xl border border-accent/25 bg-accent-soft/40 p-3.5 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-ink">
                    Можно сохранить мысль прямо рядом с материалом.
                  </p>
                  <button
                    type="button"
                    onClick={dismissNoteHint}
                    aria-label="Закрыть подсказку"
                    className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => noteRef.current?.focus()}
                  className="mt-2 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  Добавить заметку
                </button>
              </aside>
            )}
            <label
              htmlFor="lesson-note"
              className="text-[11px] text-muted"
            >
              Заметка к уроку
            </label>
            <textarea
              ref={noteRef}
              id="lesson-note"
              value={note}
              onChange={(event) => onNoteChange(key, event.target.value)}
              rows={4}
              placeholder="Конспект, вопросы, что застряло…"
              className="mt-2 w-full resize-y rounded-xl border border-line bg-paper/60 px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span>Сохраняется автоматически</span>
              {noteSaved && (
                <span role="status" className="font-medium text-accent">
                  Сохранено
                </span>
              )}
            </p>
            <NoteList
              items={extraNotes}
              onChange={(next) => onLessonNoteItemsChange(key, next)}
              label="Дополнительные заметки"
              addLabel="Добавить ещё заметку"
              placeholder="Ещё одна заметка к этому уроку…"
            />
            {showNoteSaved && (
              <div
                role="status"
                className="mt-3 rounded-xl border border-accent/25 bg-accent-soft/35 p-3 text-xs leading-relaxed text-ink"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">Заметка сохранена</p>
                  <button
                    type="button"
                    onClick={onDismissNoteConfirmation}
                    aria-label="Закрыть подтверждение"
                    className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </section>

          <nav className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="Навигация по урокам">
            {previous ? (
              <a
                href={lessonHref(course.id, previous.moduleIndex, previous.lessonIndex)}
                className="group rounded-xl border border-line bg-surface p-4 transition hover:border-accent/40 hover:bg-accent-soft/30"
              >
                <span className="text-[10px] text-muted">
                  ← Предыдущий
                </span>
                <span className="wrap-anywhere mt-1 block text-sm font-medium leading-snug">
                  {previous.lesson.title}
                </span>
                <span className="mt-0.5 block text-[11px] text-muted">{previous.moduleTitle}</span>
              </a>
            ) : (
              <span className="hidden sm:block" />
            )}

            {next ? (
              <a
                href={lessonHref(course.id, next.moduleIndex, next.lessonIndex)}
                className="group rounded-xl border border-line bg-surface p-4 text-right transition hover:border-accent/40 hover:bg-accent-soft/30 sm:col-start-2"
              >
                <span className="text-[10px] text-muted">
                  Следующий →
                </span>
                <span className="wrap-anywhere mt-1 block text-sm font-medium leading-snug">
                  {next.lesson.title}
                </span>
                <span className="mt-0.5 block text-[11px] text-muted">{next.moduleTitle}</span>
              </a>
            ) : (
              <a
                href={backHref}
                className="rounded-xl border border-accent/25 bg-accent-soft/40 p-4 text-right transition hover:bg-accent-soft/60 sm:col-start-2"
              >
                <span className="text-[10px] text-accent">
                  Это последний урок
                </span>
                <span className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
                  К содержанию курса
                  <ArrowRightIcon className="h-4 w-4" />
                </span>
              </a>
            )}
          </nav>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-6">
          {onboarding && onboardingActive && (
            <OnboardingChecklist
              state={onboarding}
              onSkip={onSkipOnboarding}
              firstLessonHref={firstLessonHref}
            />
          )}

          <div className="rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center gap-4">
              <ProgressRing percent={stats.percent} size={80} stroke={6} />
              <div className="text-xs leading-relaxed text-muted">
                <p className="font-medium text-ink">
                  {stats.done} из {stats.total}
                </p>
                <p>уроков пройдено</p>
                <p className="mt-1">{formatMinutes(stats.minutesLeft)} осталось</p>
              </div>
            </div>
            <a
              href={backHref}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
            >
              К содержанию курса
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="rounded-xl border border-line bg-surface p-5">
            <p className="text-[10px] text-muted">Дальше в курсе</p>
            {next ? (
              <a
                href={lessonHref(course.id, next.moduleIndex, next.lessonIndex)}
                className="wrap-anywhere mt-2 block text-sm font-medium leading-snug transition hover:text-accent"
              >
                {next.lesson.title}
                <span className="mt-1 block text-[11px] font-normal text-muted">
                  {next.moduleTitle}
                </span>
              </a>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Это последний урок курса. Можно вернуться к содержанию и повторить материал.
              </p>
            )}
          </div>
        </aside>
      </div>

      {outlineOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Содержание курса">
          <button
            type="button"
            aria-label="Закрыть содержание"
            className="absolute inset-0 bg-ink/30"
            onClick={() => setOutlineOpen(false)}
          />
          <div
            className="absolute inset-y-0 left-0 flex w-[min(21rem,90vw)] flex-col overflow-y-auto border-r border-line bg-paper p-4 shadow-xl"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('a')) setOutlineOpen(false);
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-ink">Содержание</p>
                <p className="truncate text-[11px] text-muted">{course.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setOutlineOpen(false)}
                aria-label="Закрыть содержание"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <CourseOutline course={course} progress={progress} current={{ moduleIndex, lessonIndex }} />
          </div>
        </div>
      )}
    </div>
  );
}
