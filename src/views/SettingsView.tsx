import { useState } from 'react';
import type { AppState } from '../types';
import type { AuthUser } from '../lib/auth';
import { signOut } from '../lib/auth';
import type { BackupMode } from '../lib/backup';
import type { CloudSyncStatus } from '../lib/useCloudSync';
import type { PwaState } from '../lib/usePwaUpdate';
import { resolveStorageStatus } from '../lib/storageStatus';
import { AuthSetupCard } from '../components/AuthSetupCard';
import { AiProvidersSection } from '../components/AiProvidersSection';
import { BackupPanel } from '../components/BackupPanel';
import { InstallCard } from '../components/InstallCard';
import { PasswordCard } from '../components/PasswordCard';
import { TelegramSettings } from '../components/TelegramSettings';
import { ArrowLeftIcon, ArrowRightIcon } from '../components/Icons';

type SettingsSection = 'account' | 'telegram' | 'ai' | 'backup' | 'app' | 'security';

const SECTIONS: Array<{ id: SettingsSection; label: string }> = [
  { id: 'account', label: 'Аккаунт и синхронизация' },
  { id: 'telegram', label: 'Telegram-уведомления' },
  { id: 'ai', label: 'AI-провайдеры' },
  { id: 'backup', label: 'Резервные копии' },
  { id: 'app', label: 'Приложение и офлайн' },
  { id: 'security', label: 'Безопасность' },
];

function asSection(value: string | undefined): SettingsSection {
  return SECTIONS.some((item) => item.id === value) ? (value as SettingsSection) : 'account';
}

export function SettingsView({
  section: rawSection,
  user,
  configured,
  syncStatus,
  syncError,
  lastSyncedAt,
  lastLocalSavedAt,
  localSaveError,
  pendingChanges,
  offline,
  onSync,
  aiSyncStatus,
  aiSyncError,
  onAiSync,
  aiSignedIn,
  pwa,
  state,
  onDownloadBackup,
  onRestoreBackup,
  onClearLibrary,
}: {
  section?: string;
  user: AuthUser | null;
  configured: boolean;
  syncStatus: CloudSyncStatus;
  syncError: string | null;
  lastSyncedAt: number | null;
  lastLocalSavedAt: number | null;
  localSaveError: string | null;
  pendingChanges: boolean;
  offline: boolean;
  onSync: () => void;
  aiSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  aiSyncError: string | null;
  onAiSync: () => void;
  aiSignedIn: boolean;
  pwa: PwaState;
  state: AppState;
  onDownloadBackup: () => void;
  onRestoreBackup: (backup: AppState, mode: BackupMode) => void;
  onClearLibrary: () => void;
}) {
  const section = asSection(rawSection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storage = resolveStorageStatus({
    signedIn: Boolean(user),
    authEnabled: configured,
    offline,
    cloudStatus: syncStatus,
    pendingChanges,
    lastLocalSavedAt,
    lastSyncedAt,
    localSaveError,
  });

  async function handleSignOut() {
    setBusy(true);
    setError(null);
    try {
      await signOut();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <a
        href="#/"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Все курсы
      </a>

      <h1 className="mt-4 font-display text-4xl tracking-tight sm:text-5xl">Настройки</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
        Аккаунт, AI-провайдеры, резервные копии, приложение и безопасность в одном месте.
      </p>

      <nav
        aria-label="Разделы настроек"
        className="mt-6 flex gap-2 overflow-x-auto border-b border-line pb-3"
      >
        {SECTIONS.map((item) => (
          <a
            key={item.id}
            href={`#/settings?section=${item.id}`}
            aria-current={section === item.id ? 'page' : undefined}
            className={[
              'inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
              section === item.id
                ? 'bg-accent-soft font-medium text-accent'
                : 'text-muted hover:bg-paper hover:text-ink',
            ].join(' ')}
          >
            {item.label}
          </a>
        ))}
      </nav>

      {section === 'account' && (
        <div className="mt-6 space-y-5">
          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] text-muted">Хранение данных</p>
                <h2 className="mt-1 font-display text-xl">{storage.label}</h2>
              </div>
              <span className="rounded-full bg-paper px-2.5 py-1 text-[11px] text-muted">
                {storage.status}
              </span>
            </div>
            <dl className="mt-4 space-y-2 text-xs leading-relaxed">
              <div>
                <dt className="text-muted">Где сохранено</dt>
                <dd className="mt-0.5 text-ink">{storage.where}</dd>
              </div>
              <div>
                <dt className="text-muted">Последнее локальное сохранение</dt>
                <dd className="mt-0.5 text-ink">{storage.lastSavedText}</dd>
              </div>
              <div>
                <dt className="text-muted">Очередь изменений</dt>
                <dd className="mt-0.5 text-ink">{storage.queueText}</dd>
              </div>
              {storage.action && (
                <div>
                  <dt className="text-muted">Что можно сделать</dt>
                  <dd className="mt-0.5 text-ink">{storage.action}</dd>
                </div>
              )}
            </dl>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {user && (
                <button
                  type="button"
                  onClick={onSync}
                  disabled={syncStatus === 'syncing'}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {syncStatus === 'syncing' ? 'Синхронизируем…' : 'Синхронизировать сейчас'}
                </button>
              )}
              {!user && configured && (
                <a
                  href="#/login"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
                >
                  Войти
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </a>
              )}
              <a
                href="#/account"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/50"
              >
                Открыть страницу аккаунта
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            </div>
            {syncError && (
              <p role="alert" className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
                {syncError}
              </p>
            )}
          </section>

          {!configured ? (
            <AuthSetupCard />
          ) : !user ? (
            <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
              <h2 className="font-display text-xl">Вы не вошли</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Без аккаунта библиотека хранится только в этом браузере. Его можно использовать
                сколько угодно — вход нужен только для синхронизации между устройствами.
              </p>
            </section>
          ) : (
            <>
              <section className="rounded-xl border border-accent/30 bg-accent-soft/30 p-5 sm:p-6">
                <p className="text-[10px] text-accent">Вы вошли</p>
                <h2 className="mt-1 break-all font-display text-xl">{user.email || 'Без почты'}</h2>
                <p className="mt-2 break-all font-mono text-[11px] text-muted">{user.id}</p>
              </section>
              <PasswordCard />
              <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
                <h2 className="font-display text-lg">Сессия</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Выход завершает сессию и очищает локальные AI-ключи и историю чатов; библиотека
                  остаётся на месте.
                </p>
                {error && (
                  <p role="alert" className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={busy}
                  className="mt-4 rounded-lg border border-danger/40 px-4 py-2 text-sm text-danger transition hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy ? 'Выходим…' : 'Выйти из аккаунта'}
                </button>
              </section>
            </>
          )}
        </div>
      )}

      {section === 'telegram' && (
        <div className="mt-6">
          <TelegramSettings user={user} configured={configured} />
        </div>
      )}

      {section === 'ai' && (
        <div className="mt-6">
          <AiProvidersSection
            syncStatus={aiSyncStatus}
            syncError={aiSyncError}
            onSync={onAiSync}
            signedIn={aiSignedIn}
          />
        </div>
      )}

      {section === 'backup' && (
        <div className="mt-6 space-y-5">
          <BackupPanel
            state={state}
            lastLocalSavedAt={lastLocalSavedAt}
            onDownload={onDownloadBackup}
            onRestore={onRestoreBackup}
            onClear={onClearLibrary}
          />
        </div>
      )}

      {section === 'app' && (
        <div className="mt-6 space-y-5">
          <InstallCard pwa={pwa} />
          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-xl">Офлайн-режим и PWA</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Оболочка приложения и сохранённые курсы открываются без сети. Изменения ждут
              подключения и отправляются в аккаунт автоматически, если вы вошли.
            </p>
            <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-paper/50 p-3">
                <dt className="text-muted">Сеть</dt>
                <dd className="mt-0.5 font-medium text-ink">{offline ? 'Офлайн' : 'Онлайн'}</dd>
              </div>
              <div className="rounded-lg border border-line bg-paper/50 p-3">
                <dt className="text-muted">Установка</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {pwa.installed ? 'Приложение установлено' : pwa.canInstall ? 'Доступна установка' : 'Можно установить из браузера'}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-paper/50 p-3">
                <dt className="text-muted">Обновление</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {pwa.needRefresh ? 'Готова новая версия' : 'Обновлено'}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-paper/50 p-3">
                <dt className="text-muted">Помощь</dt>
                <dd className="mt-0.5">
                  <a href="#/help" className="font-medium text-accent hover:underline">
                    Чеклист и ответы
                  </a>
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {section === 'security' && (
        <div className="mt-6 space-y-4">
          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-xl">Безопасность</h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted">
              <li>• Пароли аккаунта проверяет и хранит Supabase Auth; приложение не хранит пароли и их хэши.</li>
              <li>• AI-ключи не попадают в AppState, экспорт курса и резервную копию. Запомненный ключ синхронизируется только через защищённые RPC.</li>
              <li>• При выходе локальные AI-ключи и история чатов очищаются; библиотека и облачные данные остаются.</li>
              <li>• Markdown и ответы AI санитизируются DOMPurify; внешние ссылки открываются с rel=&quot;noopener noreferrer&quot;.</li>
              <li>• Запросы к AI идут прямо из браузера к выбранному провайдеру по HTTPS; внешний HTTP-endpoint запрещён.</li>
              <li>• Курсы и заметки не отправляются на сервер без явного действия пользователя.</li>
            </ul>
          </section>
          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg">Локальные данные</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Резервная копия помогает перенести библиотеку или восстановить её после очистки
              браузера. Перед очисткой данных сайта скачайте копию.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href="#/settings?section=backup"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/50"
              >
                Резервные копии
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
              <a
                href="#/account"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/50"
              >
                Аккаунт
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
