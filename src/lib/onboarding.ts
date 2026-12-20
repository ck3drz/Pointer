import type { StorageLike } from './store';

export const ONBOARDING_STORAGE_KEY = 'pointer/onboarding/v1';

export type OnboardingPath = 'ai' | 'import' | 'demo';

export type OnboardingStep =
  | 'choose-path'
  | 'open-course'
  | 'open-first-lesson'
  | 'complete-lesson'
  | 'add-note'
  | 'inspect-sync'
  | 'completed'
  | 'skipped';

export type OnboardingStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export interface OnboardingState {
  status: OnboardingStatus;
  steps: Record<OnboardingStep, boolean>;
  path?: OnboardingPath;
  startedAt?: string;
  completedAt?: string;
  lessonHintDismissed?: boolean;
  noteHintDismissed?: boolean;
  syncHintDismissed?: boolean;
  noteConfirmationDismissed?: boolean;
  skipNoticeDismissed?: boolean;
}

export const CHECKLIST_STEPS = [
  'open-course',
  'open-first-lesson',
  'complete-lesson',
  'add-note',
  'inspect-sync',
] as const;

export type ChecklistStep = (typeof CHECKLIST_STEPS)[number];

export const CHECKLIST_LABELS: Record<ChecklistStep, string> = {
  'open-course': 'Открыть курс',
  'open-first-lesson': 'Открыть первый урок',
  'complete-lesson': 'Отметить урок завершённым',
  'add-note': 'Добавить заметку',
  'inspect-sync': 'Проверить синхронизацию',
};

/**
 * В демо нет облака, поэтому чеклист короче: четыре действия вместо пяти.
 * Путь `undefined` (обучение перезапущено из «Помощи») считает все шаги.
 */
export function checklistSteps(path?: OnboardingPath): ChecklistStep[] {
  return path === 'demo'
    ? CHECKLIST_STEPS.filter((step) => step !== 'inspect-sync')
    : [...CHECKLIST_STEPS];
}

const ALL_STEPS: OnboardingStep[] = [
  'choose-path',
  'open-course',
  'open-first-lesson',
  'complete-lesson',
  'add-note',
  'inspect-sync',
  'completed',
  'skipped',
];

function emptySteps(): Record<OnboardingStep, boolean> {
  return {
    'choose-path': false,
    'open-course': false,
    'open-first-lesson': false,
    'complete-lesson': false,
    'add-note': false,
    'inspect-sync': false,
    completed: false,
    skipped: false,
  };
}

export function emptyOnboarding(): OnboardingState {
  return { status: 'not_started', steps: emptySteps() };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStatus(value: unknown): value is OnboardingStatus {
  return (
    value === 'not_started' ||
    value === 'in_progress' ||
    value === 'completed' ||
    value === 'skipped'
  );
}

function isPath(value: unknown): value is OnboardingPath {
  return value === 'ai' || value === 'import' || value === 'demo';
}

function normalizeOnboarding(value: unknown): OnboardingState {
  const state = emptyOnboarding();
  if (!isRecord(value) || !isStatus(value.status)) return state;

  state.status = value.status;
  if (isRecord(value.steps)) {
    for (const step of ALL_STEPS) {
      state.steps[step] = value.steps[step] === true;
    }
  }
  if (isPath(value.path)) state.path = value.path;
  if (typeof value.startedAt === 'string') state.startedAt = value.startedAt;
  if (typeof value.completedAt === 'string') state.completedAt = value.completedAt;
  if (value.lessonHintDismissed === true) state.lessonHintDismissed = true;
  if (value.noteHintDismissed === true) state.noteHintDismissed = true;
  if (value.syncHintDismissed === true) state.syncHintDismissed = true;
  if (value.noteConfirmationDismissed === true) state.noteConfirmationDismissed = true;
  if (value.skipNoticeDismissed === true) state.skipNoticeDismissed = true;
  return state;
}

export function loadOnboarding(storage?: StorageLike): OnboardingState {
  try {
    const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
    if (!target) return emptyOnboarding();
    const raw = target.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return emptyOnboarding();
    return normalizeOnboarding(JSON.parse(raw) as unknown);
  } catch {
    return emptyOnboarding();
  }
}

export function saveOnboarding(state: OnboardingState, storage?: StorageLike): void {
  try {
    const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
    target?.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Приватный режим может запретить запись: обучение просто не запомнится.
  }
}

export function chooseOnboardingPath(state: OnboardingState, path: OnboardingPath): OnboardingState {
  const base =
    state.status === 'in_progress'
      ? state
      : { ...emptyOnboarding(), startedAt: new Date().toISOString() };
  return {
    ...base,
    status: 'in_progress',
    path,
    steps: { ...base.steps, 'choose-path': true },
    completedAt: undefined,
  };
}

export function markOnboardingStep(state: OnboardingState, step: OnboardingStep): OnboardingState {
  if (state.status !== 'in_progress' || state.steps[step]) return state;
  const steps = { ...state.steps, [step]: true };
  if (checklistSteps(state.path).every((item) => steps[item])) {
    return {
      ...state,
      status: 'completed',
      steps: { ...steps, completed: true },
      completedAt: new Date().toISOString(),
    };
  }
  return { ...state, steps };
}

export function skipOnboarding(state: OnboardingState): OnboardingState {
  if (state.status === 'skipped') return state;
  return {
    ...state,
    status: 'skipped',
    steps: { ...state.steps, skipped: true },
  };
}

export function dismissOnboardingHint(
  state: OnboardingState,
  hint:
    | 'lessonHintDismissed'
    | 'noteHintDismissed'
    | 'syncHintDismissed'
    | 'noteConfirmationDismissed'
    | 'skipNoticeDismissed',
): OnboardingState {
  if (state[hint]) return state;
  return { ...state, [hint]: true };
}

/** Перезапуск из «Помощи»: чеклист снова виден на странице курса. */
export function beginOnboarding(): OnboardingState {
  return {
    ...emptyOnboarding(),
    status: 'in_progress',
    startedAt: new Date().toISOString(),
    steps: { ...emptySteps(), 'choose-path': true },
  };
}

export function restartOnboarding(): OnboardingState {
  return emptyOnboarding();
}

export function checklistProgress(state: OnboardingState): { done: number; total: number } {
  const steps = checklistSteps(state.path);
  const done = steps.filter((step) => state.steps[step]).length;
  return { done, total: steps.length };
}
