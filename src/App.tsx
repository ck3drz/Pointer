import { useEffect, useState } from 'react';
import type { AppState, Course, CourseBlueprint, Route, CourseTerm } from './types';
import { createCourse, emptyProgress, loadState, saveState, touchCourse } from './lib/store';
import { accountStateKey, loadAccountState } from './lib/syncStorage';
import { useCloudSync } from './lib/useCloudSync';
import type { LessonPatch } from './lib/lessonMaterial';
import { scheduleKey } from './lib/schedule';
import { AUTH_ERROR_KEY, describeAuthError, readAuthError } from './lib/auth';
import { useAuth } from './lib/useAuth';
import { createDemoCourse, DEMO_COURSE_ID } from './data/demo';
import { Header } from './components/Header';
import { CourseSidebar } from './components/CourseSidebar';
import { MobileNav } from './components/MobileNav';
import { Footer } from './components/Footer';
import { AboutView } from './views/AboutView';
import { LandingView } from './views/LandingView';
import { DashboardView } from './views/DashboardView';
import { ScheduleView } from './views/ScheduleView';
import { AddCourseView } from './views/AddCourseView';
import { CourseView } from './views/CourseView';
import { LessonView } from './views/LessonView';
import { FormatView } from './views/FormatView';
import { LoginView } from './views/LoginView';
import { AccountView } from './views/AccountView';
import { SyncConflictDialog } from './components/SyncConflictDialog';
import { PwaUpdateToast } from './components/PwaUpdateToast';
import { usePwaUpdate } from './lib/usePwaUpdate';

function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/') return { name: 'library' };
  if (path === '/import') return { name: 'import' };
  if (path === '/ai') return { name: 'ai' };
  if (path === '/format') return { name: 'format' };
  if (path === '/schedule') return { name: 'schedule' };
  if (path === '/welcome') return { name: 'welcome' };
  if (path === '/about') return { name: 'about' };
  if (path === '/demo') return { name: 'demo' };
  if (path === '/login') return { name: 'login' };
  if (path === '/account') return { name: 'account' };
  const match = /^\/course\/([\w-]+)$/.exec(path);
  if (match) return { name: 'course', id: match[1] };
  const lessonMatch = /^\/course\/([\w-]+)\/lesson\/(\d+)\/(\d+)$/.exec(path);
  if (lessonMatch) {
    return {
      name: 'lesson',
      courseId: lessonMatch[1],
      moduleIndex: Number(lessonMatch[2]),
      lessonIndex: Number(lessonMatch[3]),
    };
  }
  return { name: 'notFound' };
}

function navigate(path: string): void {
  if (window.location.hash === `#${path}`) return;
  window.location.hash = path;
}

function NotFoundView({ message }: { message?: string }) {
  return (
    <div className="mx-auto max-w-xl px-5 py-24 text-center">
      <p className="font-display text-6xl text-accent">404</p>
      <h1 className="mt-4 font-display text-3xl tracking-tight">Страница не нашлась</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        {message ?? 'Возможно, ссылка устарела или курс был удалён.'}
      </p>
      <a
        href="#/"
        className="mt-6 inline-flex rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
      >
        На главную
      </a>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  const [localStorageError, setLocalStorageError] = useState<string | null>(null);
  const [accountLoadAttempt, setAccountLoadAttempt] = useState(0);
  const [route, setRoute] = useState<Route>(() => {
    const authError = readAuthError(window.location.search);
    if (authError) {
      try {
        window.sessionStorage.setItem(AUTH_ERROR_KEY, describeAuthError(authError));
      } catch {
        // Приватный режим может запретить sessionStorage — покажем вход без текста ошибки.
      }
      return { name: 'login' };
    }
    return parseHash(window.location.hash);
  });
  const auth = useAuth();
  const currentUserId = auth.user?.id ?? null;
  const accountReady =
    !auth.loading && activeUserId === currentUserId && accountLoadError === null;
  const sync = useCloudSync(
    currentUserId,
    state,
    setState,
    accountReady && localStorageError === null,
  );
  const pwa = usePwaUpdate();

  useEffect(() => {
    if (auth.loading || activeUserId === currentUserId) return;
    try {
      const nextState = currentUserId ? loadAccountState(currentUserId) : loadState();
      setState(nextState);
      setActiveUserId(currentUserId);
      setAccountLoadError(null);
      setLocalStorageError(null);
    } catch (cause) {
      setAccountLoadError(
        cause instanceof Error
          ? cause.message
          : 'Не удалось прочитать локальные данные. Они не были изменены.',
      );
    }
  }, [auth.loading, currentUserId, activeUserId, accountLoadAttempt]);

  useEffect(() => {
    if (!accountReady) return;
    try {
      saveState(state, undefined, activeUserId ? accountStateKey(activeUserId) : undefined);
      setLocalStorageError(null);
    } catch (cause) {
      setLocalStorageError(
        cause instanceof Error
          ? `Не удалось сохранить изменения на этом устройстве: ${cause.message}`
          : 'Не удалось сохранить изменения на этом устройстве.',
      );
    }
  }, [state, accountReady, activeUserId]);

  useEffect(() => {
    if (!accountReady) return;
    const onHashChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [accountReady]);

  useEffect(() => {
    if (!accountReady) return;
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (route.name === 'course') {
      setState((prev) => touchCourse(prev, route.id));
    }
    if (route.name === 'lesson') {
      setState((prev) => touchCourse(prev, route.courseId));
    }
    if (route.name === 'demo') {
      handleOpenDemo();
    }
  }, [route, accountReady]);


  function handleImport(blueprint: CourseBlueprint) {
    const course = createCourse(blueprint, 'import');
    setState((prev) => ({
      ...prev,
      courses: [course, ...prev.courses],
      progress: { ...prev.progress, [course.id]: emptyProgress() },
    }));
    navigate(`/course/${course.id}`);
  }

  function handleOpenDemo() {
    const existing = state.courses.find((course) => course.id === DEMO_COURSE_ID);
    if (existing) {
      navigate(`/course/${existing.id}`);
      return;
    }
    const course = createDemoCourse();
    setState((prev) => ({
      ...prev,
      courses: [course, ...prev.courses],
      progress: { ...prev.progress, [course.id]: emptyProgress() },
    }));
    navigate(`/course/${course.id}`);
  }

  function handleDelete(course: Course) {
    const confirmed = window.confirm(
      `Удалить курс «${course.title}»? Прогресс и заметки тоже исчезнут.`,
    );
    if (!confirmed) return;

    setState((prev) => {
      const progress = { ...prev.progress };
      delete progress[course.id];
      const schedule = Object.fromEntries(
        Object.entries(prev.schedule).filter(([key]) => !key.startsWith(`${course.id}::`)),
      );
      return {
        ...prev,
        courses: prev.courses.filter((item) => item.id !== course.id),
        progress,
        schedule,
      };
    });

    if (route.name === 'course' && route.id === course.id) navigate('/');
  }

  function handleMoveLesson(courseId: string, lessonKey: string, iso: string) {
    setState((prev) => ({
      ...prev,
      schedule: { ...prev.schedule, [scheduleKey(courseId, lessonKey)]: iso },
    }));
  }

  function handleResetLesson(courseId: string, lessonKey: string) {
    setState((prev) => {
      const schedule = { ...prev.schedule };
      delete schedule[scheduleKey(courseId, lessonKey)];
      return { ...prev, schedule };
    });
  }

  function handleToggleDone(courseId: string, key: string, done: boolean) {
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      const nextDone = { ...progress.done };
      const nextDoneAt = { ...(progress.doneAt ?? {}) };
      if (done) {
        nextDone[key] = true;
        nextDoneAt[key] = Date.now();
      } else {
        delete nextDone[key];
        delete nextDoneAt[key];
      }
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [courseId]: { ...progress, done: nextDone, doneAt: nextDoneAt },
        },
      };
    });
  }

  function handleSetTerm(courseId: string, term: CourseTerm | null) {
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      const next = { ...progress };
      if (term) next.term = term;
      else delete next.term;
      return { ...prev, progress: { ...prev.progress, [courseId]: next } };
    });
  }

  function handleNoteChange(courseId: string, key: string, note: string) {
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      const notes = { ...progress.notes };
      if (note.trim()) notes[key] = note;
      else delete notes[key];
      return {
        ...prev,
        progress: { ...prev.progress, [courseId]: { ...progress, notes } },
      };
    });
  }

  function handleCourseNote(courseId: string, courseNote: string) {
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      return {
        ...prev,
        progress: { ...prev.progress, [courseId]: { ...progress, courseNote } },
      };
    });
  }

  function handleAddBlock(courseId: string, title: string, content: string) {
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      const block = {
        id:
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `block-${Date.now()}`,
        title,
        content,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [courseId]: { ...progress, blocks: [...(progress.blocks ?? []), block] },
        },
      };
    });
  }

  function handleDeleteBlock(courseId: string, blockId: string) {
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [courseId]: {
            ...progress,
            blocks: (progress.blocks ?? []).filter((block) => block.id !== blockId),
          },
        },
      };
    });
  }

  function handleQuizResult(
    courseId: string,
    key: string,
    result: { score: number; passed: boolean },
  ) {
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      const previous = progress.quiz?.[key];
      const passed = Boolean(previous?.passed) || result.passed;
      const wasDone = Boolean(progress.done[key]);
      const quiz = {
        ...(progress.quiz ?? {}),
        [key]: {
          bestScore: Math.max(previous?.bestScore ?? 0, result.score),
          lastScore: result.score,
          attempts: (previous?.attempts ?? 0) + 1,
          passed,
          updatedAt: Date.now(),
        },
      };
      const done = passed ? { ...progress.done, [key]: true as const } : progress.done;
      const doneAt =
        passed && !wasDone
          ? { ...(progress.doneAt ?? {}), [key]: Date.now() }
          : progress.doneAt;
      return {
        ...prev,
        progress: { ...prev.progress, [courseId]: { ...progress, quiz, done, doneAt } },
      };
    });
  }

  function handleApplyLesson(
    courseId: string,
    moduleIndex: number,
    lessonIndex: number,
    patch: LessonPatch,
  ) {
    setState((prev) => ({
      ...prev,
      courses: prev.courses.map((course) => {
        if (course.id !== courseId) return course;
        return {
          ...course,
          modules: course.modules.map((module, mi) => {
            if (mi !== moduleIndex) return module;
            return {
              ...module,
              lessons: module.lessons.map((lesson, li) => {
                if (li !== lessonIndex) return lesson;
                return {
                  ...lesson,
                  content: patch.content,
                  ...(patch.resources ? { resources: patch.resources } : {}),
                  ...(patch.quiz ? { quiz: patch.quiz } : {}),
                };
              }),
            };
          }),
        };
      }),
    }));
  }

  const activeCourse =
    route.name === 'course'
      ? state.courses.find((course) => course.id === route.id)
      : route.name === 'lesson'
        ? state.courses.find((course) => course.id === route.courseId)
        : undefined;
  const courseWorkspace =
    (route.name === 'course' || route.name === 'lesson') && activeCourse ? activeCourse : null;

  const lessonRoute = route.name === 'lesson' ? route : null;
  const lessonCourse = lessonRoute
    ? state.courses.find((course) => course.id === lessonRoute.courseId)
    : undefined;
  const lessonExists = Boolean(
    lessonCourse &&
      lessonRoute &&
      lessonCourse.modules[lessonRoute.moduleIndex]?.lessons[lessonRoute.lessonIndex],
  );

  return (
    <div className={`flex min-h-dvh flex-col pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-0 ${courseWorkspace ? (sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-72') : ''}`}>
      {courseWorkspace ? (
        <>
          <CourseSidebar
            courseTitle={courseWorkspace.title}
            course={lessonRoute ? courseWorkspace : undefined}
            progress={state.progress[courseWorkspace.id]}
            current={
              lessonRoute
                ? { moduleIndex: lessonRoute.moduleIndex, lessonIndex: lessonRoute.lessonIndex }
                : undefined
            }
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed((value) => !value)}
          />
          <div className="lg:hidden">
            <Header route={route} user={auth.user} authEnabled={auth.configured} />
          </div>
        </>
      ) : (
        <Header route={route} user={auth.user} authEnabled={auth.configured} />
      )}

      <main className="flex-1">
        {!accountReady ? (
          <section className="mx-auto max-w-xl px-5 py-20 text-center">
            <h1 className="font-display text-2xl">Открываем библиотеку</h1>
            <p role={accountLoadError ? 'alert' : 'status'} className="mt-3 text-sm text-muted">
              {accountLoadError ?? 'Проверяем аккаунт и загружаем его локальные данные…'}
            </p>
            {accountLoadError && (
              <button
                type="button"
                onClick={() => setAccountLoadAttempt((attempt) => attempt + 1)}
                className="mt-4 rounded-lg border border-line px-4 py-2 text-sm text-ink transition hover:border-accent/50"
              >
                Повторить загрузку
              </button>
            )}
          </section>
        ) : (
          <>
            {localStorageError && (
              <p
                role="alert"
                className="mx-auto mt-4 max-w-5xl rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
              >
                {localStorageError} Синхронизация приостановлена, пока локальное сохранение не
                заработает.
              </p>
            )}
            {sync.error && route.name !== 'account' && (
              <p
                role="alert"
                className="mx-auto mt-4 max-w-5xl rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
              >
                {sync.error}
              </p>
            )}
        {route.name === 'library' &&
          (state.courses.length === 0 ? (
            <LandingView onOpenDemo={handleOpenDemo} hasCourses={state.courses.length > 0} />
          ) : (
            <DashboardView
              courses={state.courses}
              progress={state.progress}
              onDelete={handleDelete}
            />
          ))}

        {route.name === 'schedule' && (
          <ScheduleView
            courses={state.courses}
            progress={state.progress}
            schedule={state.schedule}
            onMoveLesson={handleMoveLesson}
            onResetLesson={handleResetLesson}
          />
        )}

        {route.name === 'welcome' && (
          <LandingView onOpenDemo={handleOpenDemo} hasCourses={state.courses.length > 0} />
        )}

        {route.name === 'about' && <AboutView />}

        {(route.name === 'import' || route.name === 'ai') && (
          <AddCourseView
            initialMode={route.name === 'ai' ? 'ai' : 'manual'}
            onImport={handleImport}
          />
        )}

        {route.name === 'format' && <FormatView />}

        {route.name === 'login' && (
          <LoginView user={auth.user} configured={auth.configured} />
        )}

        {route.name === 'account' && (
          <AccountView
            user={auth.user}
            configured={auth.configured}
            syncStatus={sync.status}
            syncError={sync.error}
            lastSyncedAt={sync.lastSyncedAt}
            onSync={sync.retry}
            pwa={pwa}
          />
        )}

        {route.name === 'course' &&
          (activeCourse ? (
            <CourseView
              key={activeCourse.id}
              course={activeCourse}
              progress={state.progress[activeCourse.id]}
              onCourseNoteChange={(note) => handleCourseNote(activeCourse.id, note)}
              onAddBlock={(title, content) => handleAddBlock(activeCourse.id, title, content)}
              onDeleteBlock={(blockId) => handleDeleteBlock(activeCourse.id, blockId)}
              term={state.progress[activeCourse.id]?.term}
              onTermChange={(term) => handleSetTerm(activeCourse.id, term)}
            />
          ) : (
            <NotFoundView message="Курс не найден — возможно, он был удалён из этой библиотеки." />
          ))}

        {lessonRoute &&
          (lessonCourse && lessonExists ? (
            <LessonView
              key={`${lessonCourse.id}-${lessonRoute.moduleIndex}-${lessonRoute.lessonIndex}`}
              course={lessonCourse}
              progress={state.progress[lessonCourse.id]}
              moduleIndex={lessonRoute.moduleIndex}
              lessonIndex={lessonRoute.lessonIndex}
              onToggleDone={(key, done) => handleToggleDone(lessonCourse.id, key, done)}
              onNoteChange={(key, note) => handleNoteChange(lessonCourse.id, key, note)}
              onQuizComplete={(key, result) => handleQuizResult(lessonCourse.id, key, result)}
              onApplyLesson={(patch) =>
                handleApplyLesson(
                  lessonCourse.id,
                  lessonRoute.moduleIndex,
                  lessonRoute.lessonIndex,
                  patch,
                )
              }
            />
          ) : (
            <NotFoundView message="Урок не найден — возможно, курс изменился или был удалён." />
          ))}

        {route.name === 'notFound' && <NotFoundView />}
          </>
        )}
      </main>

      <PwaUpdateToast
        visible={
          pwa.needRefresh &&
          !pwa.updateDismissed &&
          route.name !== 'account' &&
          (!accountReady || sync.conflicts.length === 0)
        }
        onUpdate={pwa.applyUpdate}
        onDismiss={pwa.dismissUpdate}
      />
      <SyncConflictDialog
        conflicts={accountReady ? sync.conflicts : []}
        choices={sync.choices}
        onChoose={sync.chooseConflict}
        onApply={sync.applyChoices}
        onDismiss={sync.dismissConflicts}
      />
      <Footer />
      <MobileNav route={route} user={auth.user} authEnabled={auth.configured} />
    </div>
  );
}
