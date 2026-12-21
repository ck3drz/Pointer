import { useEffect, useState, type ReactNode } from 'react';
import type { Route } from '../types';
import type { AuthUser } from '../lib/auth';
import { applyTheme, writeStoredTheme, type ThemeName } from '../lib/theme';
import { BookIcon, ClockIcon, MoreIcon, PlusIcon, SparkIcon, UserIcon } from './Icons';

interface MobileNavProps {
  route: Route;
  user?: AuthUser | null;
  authEnabled?: boolean;
  onOpenDemo?: () => void;
}

function NavItem({
  href,
  active,
  label,
  icon,
}: {
  href: string;
  active: boolean;
  label: string;
  icon: ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
        active ? 'text-accent' : 'text-muted'
      }`}
    >
      {icon}
      <span>{label}</span>
    </a>
  );
}

function AddSheet({ onClose, onOpenDemo }: { onClose: () => void; onOpenDemo?: () => void }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const itemClass = 'flex min-h-12 items-center border-b border-line text-ink';

  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Добавить курс">
      <button type="button" onClick={onClose} aria-label="Закрыть" className="absolute inset-0 bg-ink/30" />
      <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-5">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" aria-hidden="true" />
        <p className="mb-2 font-display text-lg">Добавить курс</p>
        <nav className="flex flex-col text-[15px]" aria-label="Способы добавить курс">
          <a href="#/import" onClick={onClose} className={itemClass}>
            Импортировать JSON
          </a>
          <a href="#/ai" onClick={onClose} className={itemClass}>
            Создать с помощью AI
          </a>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenDemo?.();
            }}
            className={`${itemClass} w-full text-left`}
          >
            Открыть демо
          </button>
        </nav>
      </div>
    </div>
  );
}

function MoreSheet({ onClose }: { onClose: () => void }) {
  const [theme, setTheme] = useState<ThemeName>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  const nextTheme: ThemeName = theme === 'dark' ? 'light' : 'dark';

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function toggleTheme() {
    applyTheme(nextTheme);
    writeStoredTheme(nextTheme);
    setTheme(nextTheme);
  }

  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Ещё">
      <button type="button" onClick={onClose} aria-label="Закрыть" className="absolute inset-0 bg-ink/30" />
      <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-5">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" aria-hidden="true" />
        <nav className="flex flex-col text-[15px]" aria-label="Дополнительно">
          <a href="#/format" onClick={onClose} className="flex min-h-12 items-center border-b border-line text-ink">
            Формат Course Blueprint
          </a>
          <a href="#/help" onClick={onClose} className="flex min-h-12 items-center border-b border-line text-ink">
            Помощь и обучение
          </a>
          <a href="#/settings" onClick={onClose} className="flex min-h-12 items-center border-b border-line text-ink">
            Настройки
          </a>
          <a href="#/about" onClick={onClose} className="flex min-h-12 items-center border-b border-line text-ink">
            О проекте
          </a>
          <button
            type="button"
            onClick={toggleTheme}
            className="flex min-h-12 w-full cursor-pointer items-center text-left text-ink"
          >
            {nextTheme === 'dark' ? 'Тёмная тема' : 'Светлая тема'}
          </button>
        </nav>
      </div>
    </div>
  );
}

export function MobileNav({ route, user = null, authEnabled = false, onOpenDemo }: MobileNavProps) {
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const inLibrary = route.name === 'library' || route.name === 'course' || route.name === 'lesson';
  const inImport = route.name === 'import' || route.name === 'ai';
  const inAccount = route.name === 'account' || route.name === 'login';
  const hideDock = assistantOpen && route.name === 'lesson';

  useEffect(() => {
    function onAssistantState(event: Event) {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      setAssistantOpen(Boolean(detail?.open));
    }
    window.addEventListener('assistant:state', onAssistantState);
    return () => window.removeEventListener('assistant:state', onAssistantState);
  }, []);

  useEffect(() => {
    if (route.name !== 'lesson') setAssistantOpen(false);
  }, [route.name]);

  return (
    <>
      {!hideDock && (
      <nav
        aria-label="Нижняя навигация"
        className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40 mx-auto max-w-md rounded-full border border-line bg-surface shadow-[0_8px_24px_-12px_rgba(17,17,17,0.35)] md:hidden"
      >
        <div className="flex items-stretch px-2 py-1">
          <NavItem href="#/" active={inLibrary} label="Курсы" icon={<BookIcon className="h-5 w-5" />} />
          <NavItem
            href="#/schedule"
            active={route.name === 'schedule'}
            label="Расписание"
            icon={<ClockIcon className="h-5 w-5" />}
          />
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={addOpen}
            aria-current={inImport ? 'page' : undefined}
            className={`flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] ${
              inImport ? 'text-accent' : 'text-muted'
            }`}
          >
            <PlusIcon className="h-5 w-5" />
            <span>Добавить</span>
          </button>
          {authEnabled && (
            <NavItem
              href={user ? '#/account' : '#/login'}
              active={inAccount}
              label={user ? 'Аккаунт' : 'Войти'}
              icon={<UserIcon className="h-5 w-5" />}
            />
          )}
          {route.name === 'lesson' && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('assistant:toggle'))}
              aria-label="AI-ассистент урока"
              className="flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] text-muted"
            >
              <SparkIcon className="h-5 w-5" />
              <span>AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={open}
            className="flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] text-muted"
          >
            <MoreIcon className="h-5 w-5" />
            <span>Ещё</span>
          </button>
        </div>
      </nav>
      )}
      {open && <MoreSheet onClose={() => setOpen(false)} />}
      {addOpen && <AddSheet onClose={() => setAddOpen(false)} onOpenDemo={onOpenDemo} />}
    </>
  );
}
