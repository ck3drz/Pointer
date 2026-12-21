import {
  CHECKLIST_LABELS,
  checklistProgress,
  checklistSteps,
  type OnboardingState,
} from '../lib/onboarding';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from '../components/Icons';

const STATUS_TEXT: Record<OnboardingState['status'], string> = {
  not_started: 'Ещё не начиналось',
  in_progress: 'В процессе',
  completed: 'Завершено',
  skipped: 'Пропущено',
};

export function HelpView({
  onboarding,
  hasCourses,
  onResume,
  onRestart,
}: {
  onboarding: OnboardingState;
  hasCourses: boolean;
  onResume: () => void;
  onRestart: () => void;
}) {
  const progress = checklistProgress(onboarding);
  const steps = checklistSteps(onboarding.path);

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <a
        href="#/"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Все курсы
      </a>

      <h1 className="mt-4 font-display text-4xl tracking-tight sm:text-5xl">Помощь</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
        Короткое обучение помогает пройти первый сценарий: выбрать путь, открыть курс, отметить
        урок и разобраться с заметками и синхронизацией.
      </p>

      <section className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] text-muted">Обучение</p>
            <h2 className="mt-1 font-display text-xl">Освоение поинтера</h2>
          </div>
          <span className="rounded-full bg-paper px-2.5 py-1 text-[11px] text-muted">
            {STATUS_TEXT[onboarding.status]} · {progress.done} из {progress.total}
          </span>
        </div>

        <ul className="mt-4 space-y-2.5" aria-label="Шаги обучения">
          {steps.map((step) => {
            const done = onboarding.steps[step];
            return (
              <li key={step} className="flex items-start gap-2.5 text-sm leading-snug">
                <span
                  className={[
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                    done
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-line bg-paper text-transparent',
                  ].join(' ')}
                  aria-hidden="true"
                >
                  <CheckIcon className="h-3 w-3" />
                </span>
                <span className={`min-w-0 flex-1 ${done ? 'text-muted' : 'text-ink'}`}>
                  {CHECKLIST_LABELS[step]}
                </span>
                <span className={`shrink-0 text-[10px] ${done ? 'text-accent' : 'text-muted'}`}>
                  {done ? 'Завершено' : 'Ожидает'}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          {onboarding.status === 'in_progress' ? (
            <>
              <button
                type="button"
                onClick={onResume}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                Продолжить обучение
                <ArrowRightIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:border-accent/40 hover:text-ink"
              >
                Начать заново
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              {onboarding.status === 'completed'
                ? 'Пройти обучение заново'
                : onboarding.status === 'skipped'
                  ? 'Вернуться к обучению'
                  : 'Начать обучение'}
              <ArrowRightIcon className="h-4 w-4" />
            </button>
          )}
          {hasCourses && onboarding.status === 'in_progress' && (
            <span className="text-xs leading-relaxed text-muted">
              Чеклист также виден на странице курса.
            </span>
          )}
        </div>
      </section>

      <section className="mt-5 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-xl">Короткие ответы</h2>
        <dl className="mt-4 space-y-4 text-sm leading-relaxed">
          <div>
            <dt className="font-medium text-ink">Где хранятся курсы и заметки?</dt>
            <dd className="mt-1 text-muted">
              В гостевом режиме данные остаются в этом браузере. После входа в аккаунт курсы,
              прогресс, заметки и расписание синхронизируются между устройствами.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Что делать без интернета?</dt>
            <dd className="mt-1 text-muted">
              Изменения сохраняются локально и отправятся в облако, когда сеть вернётся. Ключ
              AI-провайдера с отмеченным «Запомнить» шифруется в базе и синхронизируется с вашим аккаунтом.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-ink">Как импортировать свой курс?</dt>
            <dd className="mt-1 text-muted">
              Подготовьте JSON по формату Course Blueprint v1 на странице{' '}
              <a href="#/format" className="font-medium text-accent hover:underline">
                «Формат»
              </a>{' '}
              и вставьте его на странице{' '}
              <a href="#/import" className="font-medium text-accent hover:underline">
                «Импорт»
              </a>
              .
            </dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          <a
            href="#/import"
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-3.5 py-2 text-sm text-ink transition hover:border-accent/40"
          >
            Импорт курса
          </a>
          <a
            href="#/ai"
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-3.5 py-2 text-sm text-ink transition hover:border-accent/40"
          >
            AI-генерация
          </a>
          <a
            href="#/demo"
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-3.5 py-2 text-sm text-ink transition hover:border-accent/40"
          >
            Демо-курс
          </a>
          <a
            href="#/format"
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-3.5 py-2 text-sm text-ink transition hover:border-accent/40"
          >
            Формат курса
          </a>
        </div>
      </section>
    </div>
  );
}
