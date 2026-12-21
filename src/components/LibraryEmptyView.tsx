import { ArrowRightIcon, BookIcon, SparkIcon, UploadIcon } from './Icons';

/** Пустая библиотека после пропуска обучения: без маркетингового hero, только следующие шаги. */
export function LibraryEmptyView({ onOpenDemo }: { onOpenDemo: () => void }) {
  return (
    <section className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <p className="inline-flex items-center gap-2 text-[10px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        Библиотека
      </p>
      <h1 className="mt-4 font-display text-4xl leading-tight tracking-tight sm:text-5xl">
        В вашей библиотеке пока нет курсов
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
        Импортируйте готовый план, создайте курс с AI или посмотрите демо. Регистрация не нужна:
        библиотека сохраняется в этом браузере.
      </p>

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <a
          href="#/import"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <UploadIcon className="h-4 w-4" />
          Импортировать курс
        </a>
        <a
          href="#/ai"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink transition hover:border-accent/40 hover:bg-accent-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <SparkIcon className="h-4 w-4 text-muted" />
          Создать с помощью AI
        </a>
        <button
          type="button"
          onClick={onOpenDemo}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink transition hover:border-accent/40 hover:bg-accent-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <BookIcon className="h-4 w-4 text-muted" />
          Открыть демо
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
        <a
          href="#/settings?section=backup"
          className="inline-flex items-center gap-1.5 transition hover:text-ink"
        >
          Восстановить из копии
        </a>
        <a
          href="#/welcome"
          className="inline-flex items-center gap-1.5 transition hover:text-ink"
        >
          Как это работает
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </a>
      </div>
    </section>
  );
}
