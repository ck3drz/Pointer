import { useState } from 'react';
import type { Route } from '../types';
import type { AuthUser } from '../lib/auth';
import type { CloudSyncStatus } from '../lib/useCloudSync';
import { applyTheme, writeStoredTheme, type ThemeName } from '../lib/theme';
import { CloudStatus } from './CloudStatus';
import { Logo } from './Logo';

function linkClass(active: boolean): string {
  return [
    'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
    active ? 'text-ink' : 'text-muted hover:text-ink',
  ].join(' ');
}

function MoonGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

function SunGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function Header({
  route,
  user = null,
  authEnabled = false,
  syncStatus = 'idle',
  syncError = null,
  syncLastSyncedAt = null,
  lastLocalSavedAt = null,
  localSaveError = null,
  syncPending = false,
  onRetrySync,
  onDownloadBackup,
  offline = false,
  syncTraining = false,
  onInspectSync,
}: {
  route: Route;
  user?: AuthUser | null;
  authEnabled?: boolean;
  syncStatus?: CloudSyncStatus;
  syncError?: string | null;
  syncLastSyncedAt?: number | null;
  lastLocalSavedAt?: number | null;
  localSaveError?: string | null;
  syncPending?: boolean;
  onRetrySync?: () => void;
  onDownloadBackup?: () => void;
  offline?: boolean;
  syncTraining?: boolean;
  onInspectSync?: () => void;
}) {
  const inLibrary = route.name === 'library' || route.name === 'course' || route.name === 'lesson';
  const [theme, setTheme] = useState<ThemeName>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  const nextTheme: ThemeName = theme === 'dark' ? 'light' : 'dark';

  function toggleTheme() {
    applyTheme(nextTheme);
    writeStoredTheme(nextTheme);
    setTheme(nextTheme);
  }
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-11 max-w-6xl flex-wrap items-center justify-between gap-x-6 px-5 sm:flex-nowrap sm:px-8">
        <a href="#/" className="flex min-w-0 items-center" aria-label="поинтер — на главную">
          <Logo />
        </a>


        <nav
          className="order-3 hidden w-full items-center gap-4 md:order-2 md:flex md:w-auto lg:gap-4 xl:gap-6"
          aria-label="Основная навигация"
        >
          <a
            href="#/"
            className={linkClass(inLibrary)}
            aria-current={inLibrary ? 'page' : undefined}
          >
            Курсы
          </a>
          <a
            href="#/schedule"
            className={linkClass(route.name === 'schedule')}
            aria-current={route.name === 'schedule' ? 'page' : undefined}
          >
            Расписание
          </a>
          <a
            href="#/format"
            className={linkClass(route.name === 'format')}
            aria-current={route.name === 'format' ? 'page' : undefined}
          >
            Формат
          </a>
          <a
            href="#/help"
            className={linkClass(route.name === 'help')}
            aria-current={route.name === 'help' ? 'page' : undefined}
          >
            Помощь
          </a>
          <a
            href="#/about"
            className={linkClass(route.name === 'about')}
            aria-current={route.name === 'about' ? 'page' : undefined}
          >
            О проекте
          </a>
          <a
            href="#/settings"
            className={`${linkClass(route.name === 'settings')} hidden xl:inline-flex`}
            aria-current={route.name === 'settings' ? 'page' : undefined}
          >
            Настройки
          </a>
          <button
            type="button"
            onClick={toggleTheme}
            className={`${linkClass(false)} cursor-pointer`}
            aria-label={nextTheme === 'dark' ? 'Включить тёмную тему' : 'Включить светлую тему'}
          >
            {nextTheme === 'dark' ? <MoonGlyph /> : <SunGlyph />}
          </button>
          {authEnabled && (
            <a
              href="#/account"
              className={linkClass(route.name === 'account' || route.name === 'login')}
              title={user ? 'Аккаунт' : 'Войти'}
              aria-current={route.name === 'account' || route.name === 'login' ? 'page' : undefined}
            >
              {user ? 'Аккаунт' : 'Войти'}
            </a>
          )}
        </nav>

        <div className="order-2 ml-auto flex shrink-0 items-center md:order-3 md:ml-0">
          <CloudStatus
            user={user}
            authEnabled={authEnabled}
            status={syncStatus}
            error={syncError}
            lastSyncedAt={syncLastSyncedAt}
            lastLocalSavedAt={lastLocalSavedAt}
            localStorageError={localSaveError}
            pendingChanges={syncPending}
            offline={offline}
            training={syncTraining}
            onInspect={onInspectSync}
            onRetry={onRetrySync}
            onDownloadBackup={onDownloadBackup}
          />
        </div>
      </div>
    </header>
  );
}
