import type { OnboardingPath, OnboardingState } from '../lib/onboarding';
import { ArrowRightIcon, BookIcon, SparkIcon, UploadIcon } from './Icons';

const PATHS: Array<{
  path: OnboardingPath;
  title: string;
  text: string;
  icon: typeof SparkIcon;
  primary?: boolean;
}> = [
  {
    path: 'import',
    title: 'Импортировать готовый курс',
    text: 'Загрузите JSON или вставьте ответ нейросети — первый урок откроется сразу после проверки.',
    icon: UploadIcon,
    primary: true,
  },
  {
    path: 'ai',
    title: 'Создать курс с помощью AI',
    text: 'Сформируем структуру курса по теме и цели. Нужен ваш ключ провайдера.',
    icon: SparkIcon,
  },
  {
    path: 'demo',
    title: 'Попробовать демо',
    text: 'Посмотрите, как устроены курс, уроки и прогресс.',
    icon: BookIcon,
  },
];

const PATH_LABEL: Record<OnboardingPath, string> = {
  ai: 'AI',
  import: 'импорт',
  demo: 'демо',
};

export function OnboardingStartView({
  state,
  onChoosePath,
  onResume,
  onSkip,
}: {
  state: OnboardingState;
  onChoosePath: (path: OnboardingPath) => void;
  onResume: () => void;
  onSkip: () => void;
}) {
  const inProgress = state.status === 'in_progress' && Boolean(state.path);

  return (
    <section className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <p className="inline-flex items-center gap-2 text-[10px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        Первые шаги в поинтере
      </p>
      <h1 className="mt-4 font-display text-4xl leading-tight tracking-tight sm:text-5xl">
        Как начнём?
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
        Выберите, с чего удобнее начать. Регистрация и AI не обязательны: готовый курс можно
        импортировать и учиться локально. Обучение можно пропустить в любой момент.
      </p>

      {inProgress && state.path && (
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent-soft/35 p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">Обучение уже начато</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Можно продолжить с пути «{PATH_LABEL[state.path]}» или выбрать другой.
            </p>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2"
          >
            Продолжить обучение
            <ArrowRightIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="mt-8 grid gap-3">
        {PATHS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onChoosePath(item.path)}
              className={[
                'group flex min-h-16 w-full items-start gap-4 rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:items-center sm:p-5',
                item.primary
                  ? 'border-accent/45 bg-accent-soft/40 hover:border-accent hover:bg-accent-soft/65'
                  : 'border-line bg-surface hover:border-accent/45 hover:bg-accent-soft/30',
              ].join(' ')}
            >
              <span
                className={[
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                  item.primary ? 'bg-accent text-on-accent' : 'bg-accent-soft text-accent',
                ].join(' ')}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg leading-snug text-ink">
                  {item.title}
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-muted">{item.text}</span>
              </span>
              <ArrowRightIcon className="mt-1 h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent sm:mt-0" />
            </button>
          );
        })}
      </div>

      <div className="mt-7">
        <button
          type="button"
          onClick={onSkip}
          className="inline-flex min-h-11 items-center text-sm text-muted underline decoration-line underline-offset-4 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Пропустить обучение
        </button>
      </div>
    </section>
  );
}
