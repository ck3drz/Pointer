import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { TextAnnotation } from './lib/annotations';
import type { NoteItem } from './lib/notes';
import type { AppState, Course, CourseBlueprint, CourseProgress, CourseTerm, Route, Schedule } from './types';
import { createCourse, emptyProgress, emptyState, loadState, saveState, touchCourse } from './lib/store';
import { accountStateKey, loadAccountState } from './lib/syncStorage';
import { libraryToJson } from './lib/export';
import { downloadText } from './lib/download';
import { applyBackup, backupFilename, type BackupMode } from './lib/backup';
import { readLastLocalSave, writeLastLocalSave } from './lib/storageStatus';
import { readSignOutNotice, shouldShowSignOutNotice, writeSignOutNotice } from './lib/signOutNotice';
import { planCourse, type PlanCourseOptions } from './lib/coursePlanning';
import { shiftQueueWeek } from './lib/scheduleShift';
import { nextLesson } from './lib/plan';
import { useCloudSync } from './lib/useCloudSync';
import type { LessonPatch } from './lib/lessonMaterial';
import { scheduleKey } from './lib/schedule';
import { safeReturnTo } from './lib/routes';
import { AUTH_ERROR_KEY, describeAuthError, readAuthError } from './lib/auth';
import { useAuth } from './lib/useAuth';
import {
  beginOnboarding,
  chooseOnboardingPath,
  checklistProgress,
  dismissOnboardingHint,
  loadOnboarding,
  markOnboardingStep,
  saveOnboarding,
  skipOnboarding,
  type OnboardingPath,
  type OnboardingState,
  type OnboardingStep,
} from './lib/onboarding';
import { emptyDemoState, loadDemoState, saveDemoState, type DemoState } from './lib/demoState';
import { DEMO_COURSE_ID } from './data/demo';
import { Header } from './components/Header';
import { CourseSidebar } from './components/CourseSidebar';
import { MobileNav } from './components/MobileNav';
import { Footer } from './components/Footer';
import { LibraryEmptyView } from './components/LibraryEmptyView';
import { OnboardingStartView } from './components/OnboardingStartView';
import { SyncConflictDialog } from './components/SyncConflictDialog';
import { PwaUpdateToast } from './components/PwaUpdateToast';
import { CloseIcon } from './components/Icons';
import { usePwaUpdate } from './lib/usePwaUpdate';
import { useAiAccountSync } from './lib/useAiAccountSync';
import { useTelegramSync } from './lib/useTelegramSync';

const AboutView = lazy(() => import('./views/AboutView').then((module) => ({ default: module.AboutView })));
const LandingView = lazy(() => import('./views/LandingView').then((module) => ({ default: module.LandingView })));
const DashboardView = lazy(() => import('./views/DashboardView').then((module) => ({ default: module.DashboardView })));
const ScheduleView = lazy(() => import('./views/ScheduleView').then((module) => ({ default: module.ScheduleView })));
const AddCourseView = lazy(() => import('./views/AddCourseView').then((module) => ({ default: module.AddCourseView })));
const CourseView = lazy(() => import('./views/CourseView').then((module) => ({ default: module.CourseView })));
const LessonView = lazy(() => import('./views/LessonView').then((module) => ({ default: module.LessonView })));
const FormatView = lazy(() => import('./views/FormatView').then((module) => ({ default: module.FormatView })));
const HelpView = lazy(() => import('./views/HelpView').then((module) => ({ default: module.HelpView })));
const LoginView = lazy(() => import('./views/LoginView').then((module) => ({ default: module.LoginView })));
const AccountView = lazy(() => import('./views/AccountView').then((module) => ({ default: module.AccountView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((module) => ({ default: module.SettingsView })));
const CourseReadyView = lazy(() => import('./views/CourseReadyView').then((module) => ({ default: module.CourseReadyView })));
const PrintView = lazy(() => import('./views/PrintView').then((module) => ({ default: module.PrintView })));

function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const queryIndex = raw.indexOf('?');
  const path = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  const params = new URLSearchParams(queryIndex === -1 ? '' : raw.slice(queryIndex + 1));
  if (path === '/') return { name: 'library' };
  if (path === '/import') return { name: 'import' };
  if (path === '/ai') return { name: 'ai' };
  if (path === '/format') return { name: 'format' };
  if (path === '/help') return { name: 'help' };
  if (path === '/schedule') return { name: 'schedule' };
  if (path === '/welcome') return { name: 'welcome' };
  if (path === '/about') return { name: 'about' };
  if (path === '/demo') return { name: 'demo' };
  if (path === '/login') return { name: 'login' };
  if (path === '/account') return { name: 'account' };
  if (path === '/settings') {
    return { name: 'settings', section: params.get('section') ?? undefined };
  }
  if (path === '/account/ai') {
    return {
      name: 'accountAi',
      returnTo: safeReturnTo(params.get('returnTo')),
      action: params.get('action') ?? undefined,
    };
  }
  const printLessonMatch = /^\/course\/([\w-]+)\/lesson\/(\d+)\/(\d+)\/print$/.exec(path);
  if (printLessonMatch) {
    return {
      name: 'print',
      courseId: printLessonMatch[1],
      moduleIndex: Number(printLessonMatch[2]),
      lessonIndex: Number(printLessonMatch[3]),
    };
  }
  const printCourseMatch = /^\/course\/([\w-]+)\/print$/.exec(path);
  if (printCourseMatch) return { name: 'print', courseId: printCourseMatch[1] };
  const readyMatch = /^\/course\/([\w-]+)\/ready$/.exec(path);
  if (readyMatch) return { name: 'ready', id: readyMatch[1] };
  const match = /^\/course\/([\w-]+)$/.exec(path);
  if (match) return { name: 'course', id: match[1] };
  const lessonMatch = /^\/course\/([\w-]+)\/lesson\/(\d+)\/(\d+)$/.exec(path);
  if (lessonMatch) {
    return {
      name: 'lesson',
      courseId: lessonMatch[1],
      moduleIndex: Number(lessonMatch[2]),
      lessonIndex: Number(lessonMatch[3]),
      action: params.get('action') ?? undefined,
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
  const [onboarding, setOnboarding] = useState<OnboardingState>(() => loadOnboarding());
  const [demo, setDemo] = useState<DemoState | null>(() => loadDemoState());
  const [importResultId, setImportResultId] = useState<string | null>(null);
  const [onboardingNotice, setOnboardingNotice] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  const [localStorageError, setLocalStorageError] = useState<string | null>(null);
  const [lastLocalSavedAt, setLastLocalSavedAt] = useState<number | null>(() => readLastLocalSave());
  const [signOutNotice, setSignOutNotice] = useState(() => readSignOutNotice());
  const [scheduleUndo, setScheduleUndo] = useState<Schedule | null>(null);
  const [accountLoadAttempt, setAccountLoadAttempt] = useState(0);
  const onboardingStatusRef = useRef(onboarding.status);
  const previousUserIdRef = useRef<string | null>(null);
  const signedInCourseCountRef = useRef(0);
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
  const aiSync = useAiAccountSync(currentUserId, accountReady);
  useTelegramSync(currentUserId, state, accountReady);

  useEffect(() => {
    if (currentUserId) signedInCourseCountRef.current = state.courses.length;
  }, [currentUserId, state.courses.length]);

  useEffect(() => {
    if (auth.loading || !auth.configured) return;
    if (
      shouldShowSignOutNotice(
        previousUserIdRef.current,
        currentUserId,
        signedInCourseCountRef.current,
      )
    ) {
      setSignOutNotice(true);
      writeSignOutNotice(true);
    } else if (currentUserId) {
      setSignOutNotice(false);
      writeSignOutNotice(false);
    }
    previousUserIdRef.current = currentUserId;
  }, [auth.loading, auth.configured, currentUserId]);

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
      const savedAt = Date.now();
      writeLastLocalSave(savedAt);
      setLastLocalSavedAt(savedAt);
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
    saveOnboarding(onboarding);
  }, [onboarding]);

  useEffect(() => {
    if (demo) saveDemoState(demo);
  }, [demo]);

  useEffect(() => {
    if (onboardingStatusRef.current !== 'completed' && onboarding.status === 'completed') {
      setOnboardingNotice(
        'Обучение завершено. Вернуться к чеклисту или пройти его заново можно в разделе «Помощь».',
      );
    }
    onboardingStatusRef.current = onboarding.status;
  }, [onboarding.status]);

  // Старые версии складывали демо-курс в настоящую библиотеку. Переносим его
  // в отдельное демо-хранилище, чтобы он не смешивался с реальными курсами.
  useEffect(() => {
    if (!accountReady) return;
    const legacy = state.courses.find((course) => course.id === DEMO_COURSE_ID);
    if (!legacy) return;
    setDemo(
      (prev) =>
        prev ?? {
          course: { ...legacy, source: 'demo' },
          progress: state.progress[DEMO_COURSE_ID] ?? emptyProgress(),
        },
    );
    setState((prev) => {
      if (!prev.courses.some((course) => course.id === DEMO_COURSE_ID)) return prev;
      const progress = { ...prev.progress };
      delete progress[DEMO_COURSE_ID];
      return {
        ...prev,
        courses: prev.courses.filter((course) => course.id !== DEMO_COURSE_ID),
        progress,
      };
    });
  }, [accountReady, state.courses, state.progress]);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!accountReady) return;
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (route.name === 'demo') {
      openDemo();
      return;
    }
    if (route.name === 'ready' || route.name === 'course' || route.name === 'lesson') {
      const courseId =
        route.name === 'lesson' ? route.courseId : route.id;
      if (courseId === DEMO_COURSE_ID) ensureDemo();
      touchActiveCourse(courseId);
      advanceOnboarding('open-course');
      if (route.name === 'lesson' && route.moduleIndex === 0 && route.lessonIndex === 0) {
        advanceOnboarding('open-first-lesson');
      }
    }
    if (route.name !== 'course') setImportResultId(null);
  }, [route, accountReady]);

  function advanceOnboarding(step: OnboardingStep) {
    setOnboarding((prev) => markOnboardingStep(prev, step));
  }

  function ensureDemo() {
    setDemo((prev) => prev ?? emptyDemoState());
  }

  function touchActiveCourse(courseId: string) {
    if (courseId === DEMO_COURSE_ID) {
      setDemo((prev) => {
        const current = prev ?? emptyDemoState();
        return {
          ...current,
          progress: { ...current.progress, lastOpenedAt: Date.now() },
        };
      });
      return;
    }
    setState((prev) => touchCourse(prev, courseId));
  }

  function openDemo() {
    ensureDemo();
    setOnboarding((prev) =>
      prev.status === 'not_started' && state.courses.length === 0
        ? chooseOnboardingPath(prev, 'demo')
        : prev,
    );
    navigate(`/course/${DEMO_COURSE_ID}`);
  }

  function handleImport(
    blueprint: CourseBlueprint,
    options?: { openFirstLesson?: boolean; showResult?: boolean },
  ) {
    const course = createCourse(blueprint, 'import');
    setState((prev) => ({
      ...prev,
      courses: [course, ...prev.courses],
      progress: { ...prev.progress, [course.id]: emptyProgress() },
    }));
    setOnboarding((prev) =>
      prev.status === 'not_started' && state.courses.length === 0
        ? chooseOnboardingPath(prev, route.name === 'ai' ? 'ai' : 'import')
        : prev,
    );
    setImportResultId(options?.showResult === false ? null : course.id);
    navigate(
      options?.openFirstLesson
        ? `/course/${course.id}/lesson/0/0`
        : `/course/${course.id}/ready`,
    );
  }

  function handlePlanCourse(courseId: string, options: PlanCourseOptions, openFirst: boolean) {
    const course = state.courses.find((item) => item.id === courseId);
    if (!course) return;
    const progress = state.progress[courseId];
    const plan = planCourse(course, options, progress);
    const first = nextLesson(course, progress) ?? course.modules[0]?.lessons[0];
    const firstHref =
      first && 'moduleIndex' in first
        ? `/course/${courseId}/lesson/${first.moduleIndex}/${first.lessonIndex}`
        : `/course/${courseId}/lesson/0/0`;
    setState((prev) => {
      const currentProgress = prev.progress[courseId] ?? emptyProgress();
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [courseId]: { ...currentProgress, term: plan.term },
        },
        schedule: { ...prev.schedule, ...plan.schedule },
      };
    });
    navigate(openFirst ? firstHref : `/course/${courseId}`);
  }

  function handleOpenDemo() {
    openDemo();
  }

  function handleResetDemo() {
    const confirmed = window.confirm('Сбросить прогресс и изменения демо-курса?');
    if (!confirmed) return;
    setDemo(emptyDemoState());
  }

  function mostRecentCourse(): Course | undefined {
    return [...state.courses].sort((a, b) => {
      const aAt = state.progress[a.id]?.lastOpenedAt ?? a.createdAt;
      const bAt = state.progress[b.id]?.lastOpenedAt ?? b.createdAt;
      return bAt - aAt;
    })[0];
  }

  function handleChoosePath(path: OnboardingPath) {
    setOnboarding((prev) => chooseOnboardingPath(prev, path));
    setOnboardingNotice(null);
    if (path === 'ai') navigate('/ai');
    else if (path === 'import') navigate('/import');
    else openDemo();
  }

  function handleResumeOnboarding() {
    setOnboardingNotice(null);
    const recent = mostRecentCourse();
    if (onboarding.path === 'demo') {
      openDemo();
      return;
    }
    if (onboarding.steps['open-course'] && recent) {
      navigate(`/course/${recent.id}`);
      return;
    }
    if (onboarding.path === 'ai') navigate('/ai');
    else if (onboarding.path === 'import') navigate('/import');
    else if (recent) navigate(`/course/${recent.id}`);
    else navigate('/');
  }

  function handleRestartOnboarding() {
    setOnboarding(beginOnboarding());
    setOnboardingNotice(null);
    const recent = mostRecentCourse();
    navigate(recent ? `/course/${recent.id}` : '/');
  }

  function handleSkipOnboarding() {
    setOnboarding((prev) => skipOnboarding(prev));
    setOnboardingNotice(null);
  }

  function handleDownloadBackup() {
    downloadText(backupFilename(), libraryToJson(state), 'application/json');
  }

  function handleRestoreBackup(backup: AppState, mode: BackupMode) {
    const next = applyBackup(state, backup, mode);
    setState(next);
    setImportResultId(null);
    if (
      (route.name === 'course' || route.name === 'ready') &&
      !next.courses.some((item) => item.id === route.id)
    ) {
      navigate('/');
    } else if (
      route.name === 'lesson' &&
      !next.courses.some((item) => item.id === route.courseId)
    ) {
      navigate('/');
    }
  }

  function handleClearLibrary() {
    setState(emptyState());
    setImportResultId(null);
    if (route.name === 'course' || route.name === 'ready' || route.name === 'lesson') {
      navigate('/');
    }
  }

  function handleDismissLessonHint() {
    setOnboarding((prev) => dismissOnboardingHint(prev, 'lessonHintDismissed'));
  }

  function handleDismissNoteHint() {
    setOnboarding((prev) => dismissOnboardingHint(prev, 'noteHintDismissed'));
  }

  function handleDismissNoteConfirmation() {
    setOnboarding((prev) => dismissOnboardingHint(prev, 'noteConfirmationDismissed'));
  }

  function handleInspectSync() {
    setOnboarding((prev) => {
      const dismissed = dismissOnboardingHint(prev, 'syncHintDismissed');
      if (prev.path === 'demo') return dismissed;
      return markOnboardingStep(dismissed, 'inspect-sync');
    });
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

  function handleShiftQueueWeek() {
    const next = shiftQueueWeek(state.courses, state.progress, state.schedule);
    setScheduleUndo(state.schedule);
    setState((prev) => ({ ...prev, schedule: next }));
  }

  function handleUndoWeekShift() {
    if (!scheduleUndo) return;
    const previous = scheduleUndo;
    setScheduleUndo(null);
    setState((prev) => ({ ...prev, schedule: previous }));
  }

  function updateDemoProgress(updater: (progress: CourseProgress) => CourseProgress) {
    setDemo((prev) => {
      const current = prev ?? emptyDemoState();
      return { ...current, progress: updater(current.progress) };
    });
  }

  function updateProgress(
    courseId: string,
    updater: (progress: CourseProgress) => CourseProgress,
  ) {
    if (courseId === DEMO_COURSE_ID) {
      updateDemoProgress(updater);
      return;
    }
    setState((prev) => {
      const progress = prev.progress[courseId] ?? emptyProgress();
      return {
        ...prev,
        progress: { ...prev.progress, [courseId]: updater(progress) },
      };
    });
  }

  function handleToggleDone(courseId: string, key: string, done: boolean) {
    updateProgress(courseId, (progress) => {
      const nextDone = { ...progress.done };
      const nextDoneAt = { ...(progress.doneAt ?? {}) };
      if (done) {
        nextDone[key] = true;
        nextDoneAt[key] = Date.now();
      } else {
        delete nextDone[key];
        delete nextDoneAt[key];
      }
      return { ...progress, done: nextDone, doneAt: nextDoneAt };
    });
    if (done) advanceOnboarding('complete-lesson');
  }

  function handleAnnotationsChange(courseId: string, lessonKey: string, next: TextAnnotation[]) {
    updateProgress(courseId, (progress) => {
      const others = (progress.annotations ?? []).filter((item) => item.lessonKey !== lessonKey);
      return { ...progress, annotations: [...others, ...next] };
    });
  }

  function handleSetTerm(courseId: string, term: CourseTerm | null) {
    updateProgress(courseId, (progress) => {
      const next = { ...progress };
      if (term) next.term = term;
      else delete next.term;
      return next;
    });
  }

  function handleNoteChange(courseId: string, key: string, note: string) {
    updateProgress(courseId, (progress) => {
      const notes = { ...progress.notes };
      if (note.trim()) notes[key] = note;
      else delete notes[key];
      return { ...progress, notes };
    });
    if (note.trim()) advanceOnboarding('add-note');
  }

  function handleReadingPositionChange(courseId: string, lessonKeyValue: string, position: number) {
    updateProgress(courseId, (progress) => ({
      ...progress,
      readingPositions: {
        ...(progress.readingPositions ?? {}),
        [lessonKeyValue]: Math.max(0, Math.round(position)),
      },
    }));
  }

  function handleCourseNote(courseId: string, courseNote: string) {
    updateProgress(courseId, (progress) => ({ ...progress, courseNote }));
    if (courseNote.trim()) advanceOnboarding('add-note');
  }

  function handleLessonNoteItems(courseId: string, key: string, items: NoteItem[]) {
    updateProgress(courseId, (progress) => {
      const lessonNoteItems = { ...(progress.lessonNoteItems ?? {}) };
      if (items.length > 0) lessonNoteItems[key] = items;
      else delete lessonNoteItems[key];
      return {
        ...progress,
        ...(Object.keys(lessonNoteItems).length > 0
          ? { lessonNoteItems }
          : { lessonNoteItems: undefined }),
      };
    });
    if (items.some((item) => item.text.trim())) advanceOnboarding('add-note');
  }

  function handleCourseNoteItems(courseId: string, items: NoteItem[]) {
    updateProgress(courseId, (progress) => ({
      ...progress,
      ...(items.length > 0 ? { courseNoteItems: items } : { courseNoteItems: undefined }),
    }));
    if (items.some((item) => item.text.trim())) advanceOnboarding('add-note');
  }

  function handleAddBlock(courseId: string, title: string, content: string) {
    const block = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `block-${Date.now()}`,
      title,
      content,
      createdAt: Date.now(),
    };
    updateProgress(courseId, (progress) => ({
      ...progress,
      blocks: [...(progress.blocks ?? []), block],
    }));
  }

  function handleDeleteBlock(courseId: string, blockId: string) {
    updateProgress(courseId, (progress) => ({
      ...progress,
      blocks: (progress.blocks ?? []).filter((block) => block.id !== blockId),
    }));
  }

  function handleQuizResult(
    courseId: string,
    key: string,
    result: { score: number; passed: boolean },
  ) {
    updateProgress(courseId, (progress) => {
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
      return { ...progress, quiz, done, doneAt };
    });
    if (result.passed) advanceOnboarding('complete-lesson');
  }

  function handleApplyLesson(
    courseId: string,
    moduleIndex: number,
    lessonIndex: number,
    patch: LessonPatch,
  ) {
    const apply = (course: Course): Course => ({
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
              ...(patch.skills ? { skills: patch.skills } : {}),
            };
          }),
        };
      }),
    });
    if (courseId === DEMO_COURSE_ID) {
      setDemo((prev) => (prev ? { ...prev, course: apply(prev.course) } : prev));
      return;
    }
    setState((prev) => ({
      ...prev,
      courses: prev.courses.map((course) => (course.id === courseId ? apply(course) : course)),
    }));
  }

  const progressFor = (courseId: string): CourseProgress | undefined =>
    courseId === DEMO_COURSE_ID ? demo?.progress : state.progress[courseId];

  const activeCourse =
    route.name === 'course'
      ? route.id === DEMO_COURSE_ID
        ? demo?.course
        : state.courses.find((course) => course.id === route.id)
      : route.name === 'lesson'
        ? route.courseId === DEMO_COURSE_ID
          ? demo?.course
          : state.courses.find((course) => course.id === route.courseId)
        : undefined;
  const activeProgress = activeCourse ? progressFor(activeCourse.id) : undefined;
  const readyCourse =
    route.name === 'ready' ? state.courses.find((course) => course.id === route.id) : undefined;
  const readyProgress = readyCourse ? state.progress[readyCourse.id] : undefined;
  const printCourse =
    route.name === 'print'
      ? route.courseId === DEMO_COURSE_ID
        ? demo?.course
        : state.courses.find((course) => course.id === route.courseId)
      : undefined;
  const printProgress = printCourse ? progressFor(printCourse.id) : undefined;
  const isPrintScreen = route.name === 'print';
  const courseWorkspace =
    (route.name === 'course' || route.name === 'lesson') && activeCourse ? activeCourse : null;

  const lessonRoute = route.name === 'lesson' ? route : null;
  const lessonCourse = lessonRoute
    ? lessonRoute.courseId === DEMO_COURSE_ID
      ? demo?.course
      : state.courses.find((course) => course.id === lessonRoute.courseId)
    : undefined;
  const lessonExists = Boolean(
    lessonCourse &&
      lessonRoute &&
      lessonCourse.modules[lessonRoute.moduleIndex]?.lessons[lessonRoute.lessonIndex],
  );
  const syncTraining =
    onboarding.status === 'in_progress' &&
    onboarding.path !== 'demo' &&
    !onboarding.syncHintDismissed;
  const onboardingProgress = checklistProgress(onboarding);
  const showStartView =
    route.name === 'library' &&
    state.courses.length === 0 &&
    (onboarding.status === 'not_started' || onboarding.status === 'in_progress');

  function handleDismissSignOutNotice() {
    setSignOutNotice(false);
    writeSignOutNotice(false);
  }

  return (
    <div className={`flex min-h-dvh flex-col pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-0 ${courseWorkspace ? (sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-72') : ''}`}>
      {!isPrintScreen && (courseWorkspace ? (
        <>
          <CourseSidebar
            courseTitle={courseWorkspace.title}
            course={lessonRoute ? courseWorkspace : undefined}
            progress={activeProgress}
            current={
              lessonRoute
                ? { moduleIndex: lessonRoute.moduleIndex, lessonIndex: lessonRoute.lessonIndex }
                : undefined
            }
            collapsed={sidebarCollapsed}
            onToggle={() => setSidebarCollapsed((value) => !value)}
            user={auth.user}
            authEnabled={auth.configured}
            syncStatus={sync.status}
            syncError={sync.error}
            syncLastSyncedAt={sync.lastSyncedAt}
            lastLocalSavedAt={lastLocalSavedAt}
            localSaveError={localStorageError}
            syncPending={sync.pendingChanges}
            onRetrySync={sync.retry}
            onDownloadBackup={handleDownloadBackup}
            offline={pwa.offline}
            syncTraining={syncTraining}
            onInspectSync={handleInspectSync}
          />
          <div className="lg:hidden">
            <Header
              route={route}
              user={auth.user}
              authEnabled={auth.configured}
              syncStatus={sync.status}
              syncError={sync.error}
              syncLastSyncedAt={sync.lastSyncedAt}
              lastLocalSavedAt={lastLocalSavedAt}
              localSaveError={localStorageError}
              syncPending={sync.pendingChanges}
              onRetrySync={sync.retry}
              onDownloadBackup={handleDownloadBackup}
              offline={pwa.offline}
              syncTraining={syncTraining}
              onInspectSync={handleInspectSync}
            />
          </div>
        </>
      ) : (
        <Header
          route={route}
          user={auth.user}
          authEnabled={auth.configured}
          syncStatus={sync.status}
          syncError={sync.error}
          syncLastSyncedAt={sync.lastSyncedAt}
          lastLocalSavedAt={lastLocalSavedAt}
          localSaveError={localStorageError}
          syncPending={sync.pendingChanges}
          onRetrySync={sync.retry}
          onDownloadBackup={handleDownloadBackup}
          offline={pwa.offline}
          syncTraining={syncTraining}
          onInspectSync={handleInspectSync}
        />
      ))}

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
          <Suspense
            fallback={
              <div
                role="status"
                className="mx-auto max-w-xl px-5 py-20 text-center text-sm text-muted"
              >
                Загружаем экран…
              </div>
            }
          >
            {!isPrintScreen && localStorageError && (
              <p
                role="alert"
                className="mx-auto mt-4 max-w-5xl rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
              >
                {localStorageError} Синхронизация приостановлена, пока локальное сохранение не
                заработает.
              </p>
            )}
            {!isPrintScreen && signOutNotice && auth.configured && route.name !== 'login' && (
              <div
                role="status"
                className="mx-auto mt-4 flex max-w-5xl items-start justify-between gap-3 rounded-xl border border-accent/30 bg-accent-soft/35 px-4 py-3 text-sm text-ink"
              >
                <p className="min-w-0 leading-relaxed">
                  Вы вышли из аккаунта. Курсы остались в аккаунте —{' '}
                  <a
                    href="#/login"
                    onClick={handleDismissSignOutNotice}
                    className="font-medium text-accent hover:underline"
                  >
                    войдите снова
                  </a>
                  , чтобы их открыть.
                </p>
                <button
                  type="button"
                  onClick={handleDismissSignOutNotice}
                  aria-label="Закрыть уведомление о выходе из аккаунта"
                  className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>
            )}
            {!isPrintScreen && onboardingNotice && (
              <div
                role="status"
                className="mx-auto mt-4 flex max-w-5xl items-start justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink"
              >
                <p className="min-w-0 leading-relaxed">
                  {onboardingNotice}{' '}
                  <a
                    href="#/help"
                    onClick={() => setOnboardingNotice(null)}
                    className="font-medium text-accent hover:underline"
                  >
                    Открыть «Помощь»
                  </a>
                </p>
                <button
                  type="button"
                  onClick={() => setOnboardingNotice(null)}
                  aria-label="Закрыть уведомление об обучении"
                  className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>
            )}
            {route.name === 'library' &&
              onboarding.status === 'skipped' &&
              !onboarding.skipNoticeDismissed && (
                <div
                  role="status"
                  className="mx-auto mt-4 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink"
                >
                  <div className="min-w-0">
                    <p className="font-medium leading-relaxed">Обучение пропущено</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      Его можно открыть позже в разделе «Помощь».
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRestartOnboarding}
                      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-accent/40 bg-surface px-3.5 py-2 text-xs font-medium text-accent transition hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    >
                      Открыть обучение
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOnboarding((prev) => dismissOnboardingHint(prev, 'skipNoticeDismissed'))
                      }
                      aria-label="Закрыть уведомление об обучении"
                      className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 py-2 text-xs text-muted transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    >
                      Закрыть
                    </button>
                  </div>
                </div>
              )}
        {route.name === 'library' &&
          (state.courses.length === 0 ? (
            showStartView ? (
              <OnboardingStartView
                state={onboarding}
                onChoosePath={handleChoosePath}
                onResume={handleResumeOnboarding}
                onSkip={handleSkipOnboarding}
              />
            ) : (
              <LibraryEmptyView onOpenDemo={handleOpenDemo} />
            )
          ) : (
            <>
              {onboarding.status === 'in_progress' && (
                <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
                    <p className="min-w-0 text-xs leading-relaxed text-muted sm:text-sm">
                      Обучение поинтеру: {onboardingProgress.done} из {onboardingProgress.total}{' '}
                      шагов. Его можно продолжить с того места, где вы остановились.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleResumeOnboarding}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-accent/40 bg-surface px-3.5 py-2 text-xs font-medium text-accent transition hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        Продолжить обучение
                      </button>
                      <button
                        type="button"
                        onClick={handleSkipOnboarding}
                        className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs text-muted underline decoration-line underline-offset-4 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        Пропустить
                      </button>
                    </div>
                  </div>
                </div>
              )}
              <DashboardView
                courses={state.courses}
                progress={state.progress}
                schedule={state.schedule}
                onDelete={handleDelete}
                onOpenDemo={handleOpenDemo}
              />
            </>
          ))}

        {route.name === 'schedule' && (
          <ScheduleView
            courses={state.courses}
            progress={state.progress}
            schedule={state.schedule}
            onMoveLesson={handleMoveLesson}
            onResetLesson={handleResetLesson}
            onShiftQueueWeek={handleShiftQueueWeek}
            canUndoWeekShift={scheduleUndo !== null}
            onUndoWeekShift={handleUndoWeekShift}
          />
        )}

        {route.name === 'welcome' && (
          <LandingView onOpenDemo={handleOpenDemo} hasCourses={state.courses.length > 0} />
        )}

        {route.name === 'about' && <AboutView />}

        {route.name === 'help' && (
          <HelpView
            onboarding={onboarding}
            hasCourses={state.courses.length > 0}
            onResume={handleResumeOnboarding}
            onRestart={handleRestartOnboarding}
          />
        )}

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
            aiSyncStatus={aiSync.status}
            aiSyncError={aiSync.error}
            onAiSync={aiSync.retry}
            aiSignedIn={Boolean(currentUserId)}
            pwa={pwa}
          />
        )}

        {route.name === 'accountAi' && (
          <AccountView
            section="ai"
            returnTo={route.returnTo}
            action={route.action}
            user={auth.user}
            configured={auth.configured}
            syncStatus={sync.status}
            syncError={sync.error}
            lastSyncedAt={sync.lastSyncedAt}
            onSync={sync.retry}
            aiSyncStatus={aiSync.status}
            aiSyncError={aiSync.error}
            onAiSync={aiSync.retry}
            aiSignedIn={Boolean(currentUserId)}
            pwa={pwa}
          />
        )}

        {route.name === 'settings' && (
          <SettingsView
            section={route.section}
            user={auth.user}
            configured={auth.configured}
            syncStatus={sync.status}
            syncError={sync.error}
            lastSyncedAt={sync.lastSyncedAt}
            lastLocalSavedAt={lastLocalSavedAt}
            localSaveError={localStorageError}
            pendingChanges={sync.pendingChanges}
            offline={pwa.offline}
            onSync={sync.retry}
            aiSyncStatus={aiSync.status}
            aiSyncError={aiSync.error}
            onAiSync={aiSync.retry}
            aiSignedIn={Boolean(currentUserId)}
            pwa={pwa}
            state={state}
            onDownloadBackup={handleDownloadBackup}
            onRestoreBackup={handleRestoreBackup}
            onClearLibrary={handleClearLibrary}
          />
        )}

        {route.name === 'ready' &&
          (readyCourse ? (
            <CourseReadyView
              course={readyCourse}
              progress={readyProgress}
              existingPlan={Boolean(readyProgress?.term)}
              onOpenFirstLesson={(options) => handlePlanCourse(readyCourse.id, options, true)}
              onOpenCourse={() => navigate(`/course/${readyCourse.id}`)}
            />
          ) : (
            <NotFoundView message="Курс не найден — возможно, он был удалён из этой библиотеки." />
          ))}

        {route.name === 'print' &&
          (printCourse ? (
            <PrintView
              key={`${route.courseId}:${route.moduleIndex ?? 'all'}:${route.lessonIndex ?? 'all'}`}
              course={printCourse}
              progress={printProgress}
              moduleIndex={route.moduleIndex}
              lessonIndex={route.lessonIndex}
            />
          ) : (
            <NotFoundView message="Курс не найден — возможно, он был удалён из этой библиотеки." />
          ))}

        {route.name === 'course' &&
          (activeCourse ? (
            <CourseView
              key={activeCourse.id}
              course={activeCourse}
              progress={activeProgress}
              onCourseNoteChange={(note) => handleCourseNote(activeCourse.id, note)}
              onCourseNoteItemsChange={(items) => handleCourseNoteItems(activeCourse.id, items)}
              onAddBlock={(title, content) => handleAddBlock(activeCourse.id, title, content)}
              onDeleteBlock={(blockId) => handleDeleteBlock(activeCourse.id, blockId)}
              term={activeProgress?.term}
              onTermChange={(term) => handleSetTerm(activeCourse.id, term)}
              onboarding={onboarding}
              onSkipOnboarding={handleSkipOnboarding}
              onDismissNoteHint={handleDismissNoteHint}
              onDismissNoteConfirmation={handleDismissNoteConfirmation}
              showImportResult={importResultId === activeCourse.id}
              onDismissImportResult={() => setImportResultId(null)}
              onResetDemo={handleResetDemo}
            />
          ) : (
            <NotFoundView message="Курс не найден — возможно, он был удалён из этой библиотеки." />
          ))}

        {lessonRoute &&
          (lessonCourse && lessonExists ? (
            <LessonView
              key={`${lessonCourse.id}-${lessonRoute.moduleIndex}-${lessonRoute.lessonIndex}`}
              course={lessonCourse}
              progress={progressFor(lessonCourse.id)}
              moduleIndex={lessonRoute.moduleIndex}
              lessonIndex={lessonRoute.lessonIndex}
              chatOwnerId={activeUserId}
              onToggleDone={(key, done) => handleToggleDone(lessonCourse.id, key, done)}
              onNoteChange={(key, note) => handleNoteChange(lessonCourse.id, key, note)}
              onReadingPositionChange={(key, position) =>
                handleReadingPositionChange(lessonCourse.id, key, position)
              }
              onLessonNoteItemsChange={(key, items) =>
                handleLessonNoteItems(lessonCourse.id, key, items)
              }
              onAnnotationsChange={(key, next) => handleAnnotationsChange(lessonCourse.id, key, next)}
              onQuizComplete={(key, result) => handleQuizResult(lessonCourse.id, key, result)}
              onApplyLesson={(patch) =>
                handleApplyLesson(
                  lessonCourse.id,
                  lessonRoute.moduleIndex,
                  lessonRoute.lessonIndex,
                  patch,
                )
              }
              onboarding={onboarding}
              onSkipOnboarding={handleSkipOnboarding}
              onDismissLessonHint={handleDismissLessonHint}
              onDismissNoteHint={handleDismissNoteHint}
                onDismissNoteConfirmation={handleDismissNoteConfirmation}
              onResetDemo={handleResetDemo}
              action={lessonRoute.action}
            />
          ) : (
            <NotFoundView message="Урок не найден — возможно, курс изменился или был удалён." />
          ))}

        {route.name === 'notFound' && <NotFoundView />}
          </Suspense>
        )}
      </main>

      {!isPrintScreen && (
        <>
          <PwaUpdateToast
            visible={
              pwa.needRefresh &&
              !pwa.updateDismissed &&
              route.name !== 'account' &&
              route.name !== 'accountAi' &&
              route.name !== 'settings' &&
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
          <MobileNav
            route={route}
            user={auth.user}
            authEnabled={auth.configured}
            onOpenDemo={handleOpenDemo}
          />
        </>
      )}
    </div>
  );
}
