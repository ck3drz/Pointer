import { useState } from 'react';
import type { Course } from '../types';
import type { SyncConflict } from '../lib/syncReconciliation';

function isCourse(value: unknown): value is Course {
  return (
    typeof value === 'object' &&
    value !== null &&
    'modules' in value &&
    Array.isArray(value.modules) &&
    'title' in value &&
    typeof value.title === 'string'
  );
}

function conflictTitle(conflict: SyncConflict): string {
  if (conflict.kind === 'course') {
    return conflict.local === null || conflict.remote === null
      ? 'Удаление курса и связанные изменения'
      : 'Содержимое курса';
  }
  if (conflict.kind === 'schedule') return `Дата занятия ${conflict.lessonKey ?? ''}`;
  if (conflict.kind === 'progress') {
    if (conflict.field === 'note') return `Заметка к занятию ${conflict.lessonKey ?? ''}`;
    if (conflict.field?.startsWith('quiz')) return `Результат теста ${conflict.lessonKey ?? ''}`;
    return `Прогресс занятия ${conflict.lessonKey ?? ''}`;
  }
  if (conflict.field === 'block') return 'Пользовательский блок';
  if (conflict.field === 'annotation') return 'Аннотация к фрагменту';
  return 'Заметка к курсу';
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return 'Значение отсутствует';
  if (typeof value === 'string') return value || 'Пустое значение';
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
  return JSON.stringify(value, null, 2) ?? String(value);
}

function CourseVersion({ course }: { course: Course }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium text-ink">{course.title}</p>
        {course.goal && <p className="mt-1 text-xs text-muted">{course.goal}</p>}
        <p className="mt-1 text-[11px] text-muted">
          {course.modules.length} модулей ·{' '}
          {course.modules.reduce((count, module) => count + module.lessons.length, 0)} уроков
        </p>
      </div>
      <ul className="space-y-1 text-xs text-muted">
        {course.modules.map((module) => (
          <li key={module.title}>
            {module.title}
            <span className="ml-1 text-subtle">({module.lessons.length})</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
        className="text-xs font-medium text-accent underline decoration-accent/40 underline-offset-2"
      >
        {expanded ? 'Скрыть полное содержимое' : 'Показать полное содержимое'}
      </button>
      {expanded && (
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-3 text-[11px] leading-relaxed text-ink">
          {JSON.stringify(
            {
              audience: course.audience,
              duration: course.duration,
              modules: course.modules,
            },
            null,
            2,
          )}
        </pre>
      )}
    </div>
  );
}

function VersionChoice({
  side,
  selected,
  onChoose,
  children,
}: {
  side: 'local' | 'remote';
  selected: boolean;
  onChoose: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onChoose}
      className={`min-w-0 rounded-xl border p-4 text-left transition ${
        selected ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface hover:border-accent/50'
      }`}
    >
      <span className="mb-3 flex items-center justify-between gap-2 text-sm font-medium">
        {side === 'local' ? 'Это устройство' : 'Облако'}
        <span className="text-xs text-accent">{selected ? 'Выбрано' : 'Выбрать'}</span>
      </span>
      {children}
    </button>
  );
}

export function SyncConflictDialog({
  conflicts,
  choices,
  onChoose,
  onApply,
  onDismiss,
}: {
  conflicts: SyncConflict[];
  choices: Record<string, 'local' | 'remote'>;
  onChoose: (key: string, side: 'local' | 'remote') => void;
  onApply: () => void;
  onDismiss: () => void;
}) {
  if (conflicts.length === 0) return null;
  const selectedCount = conflicts.filter((conflict) => choices[conflict.key]).length;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/50 p-3 sm:p-6">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-conflict-title"
        className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-2xl sm:p-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-accent">Правки с двух сторон</p>
            <h2 id="sync-conflict-title" className="mt-1 font-display text-2xl tracking-tight">
              Выберите версии спорных записей
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
              Остальные данные уже синхронизированы. Ниже — записи, которые изменили и на этом
              устройстве, и в облаке. По умолчанию выбрана локальная версия; ничего не потеряется,
              пока вы не примените выбор.
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg border border-line px-3 py-2 text-xs text-muted transition hover:text-ink"
          >
            Оставить локальные
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {conflicts.map((conflict, index) => {
            const localCourse =
              conflict.kind === 'course' && isCourse(conflict.local) ? conflict.local : null;
            const remoteCourse =
              conflict.kind === 'course' && isCourse(conflict.remote) ? conflict.remote : null;
            const course = localCourse ?? remoteCourse;
            const deletionConflict =
              conflict.kind === 'course' &&
              (conflict.local === null || conflict.remote === null);
            return (
              <article key={conflict.key} className="rounded-xl border border-line p-4">
                <h3 className="font-medium text-ink">
                  {index + 1}. {conflictTitle(conflict)}
                  {course && (
                    <span className="ml-2 text-sm font-normal text-muted">
                      — {course.title}
                    </span>
                  )}
                </h3>
                {deletionConflict && (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Одна версия удаляет курс, а другая содержит изменения. Выбор стороны заменит
                    весь набор данных этого курса, включая прогресс, заметки и расписание.
                  </p>
                )}
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <VersionChoice
                    side="local"
                    selected={choices[conflict.key] === 'local'}
                    onChoose={() => onChoose(conflict.key, 'local')}
                  >
                    {localCourse ? (
                      <CourseVersion course={localCourse} />
                    ) : (
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
                        {formatValue(conflict.local)}
                      </pre>
                    )}
                  </VersionChoice>
                  <VersionChoice
                    side="remote"
                    selected={choices[conflict.key] === 'remote'}
                    onChoose={() => onChoose(conflict.key, 'remote')}
                  >
                    {remoteCourse ? (
                      <CourseVersion course={remoteCourse} />
                    ) : (
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
                        {formatValue(conflict.remote)}
                      </pre>
                    )}
                  </VersionChoice>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p aria-live="polite" className="text-xs text-muted">
            Выбрано: {selectedCount} из {conflicts.length}
          </p>
          <button
            type="button"
            disabled={selectedCount !== conflicts.length}
            onClick={onApply}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50"
          >
            Применить решения и синхронизировать
          </button>
        </div>
      </section>
    </div>
  );
}
