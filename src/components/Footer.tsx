import { Logo } from './Logo';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line bg-paper">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <a href="#/" className="inline-flex items-center" aria-label="поинтер — на главную">
            <Logo />
          </a>
          <span>— план из нейросети становится курсом</span>
        </p>
        <nav aria-label="Дополнительно" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
          <a href="#/help" className="underline decoration-line underline-offset-4 hover:text-ink">
            Помощь
          </a>
          <a href="#/format" className="underline decoration-line underline-offset-4 hover:text-ink">
            Формат
          </a>
          <a href="#/about" className="underline decoration-line underline-offset-4 hover:text-ink">
            О проекте
          </a>
          <a href="#/settings" className="underline decoration-line underline-offset-4 hover:text-ink">
            Настройки
          </a>
          <a href="#/format" className="underline decoration-line underline-offset-4 hover:text-ink">
            Документация
          </a>
          <a
            href="https://github.com/ck3drz/Pointer"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-line underline-offset-4 hover:text-ink"
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
