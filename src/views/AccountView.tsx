import { useState } from 'react';
import type { AuthUser } from '../lib/auth';
import { signOut } from '../lib/auth';
import { AuthSetupCard } from '../components/AuthSetupCard';
import { ArrowLeftIcon, ArrowRightIcon } from '../components/Icons';
import { InstallCard } from '../components/InstallCard';
import { PasswordCard } from '../components/PasswordCard';
import { AiProvidersSection } from '../components/AiProvidersSection';
import { getActiveAiConfig } from '../lib/aiSettings';
import { getAiProvider } from '../lib/aiProviders';
import type { CloudSyncStatus } from '../lib/useCloudSync';
import type { PwaState } from '../lib/usePwaUpdate';
import { detectStandalone } from '../lib/pwa';

export function AccountView({
  user,
  configured,
  syncStatus,
  syncError,
  lastSyncedAt,
  onSync,
  aiSyncStatus,
  aiSyncError,
  onAiSync,
  aiSignedIn,
  pwa,
  section = 'overview',
  returnTo,
  action,
}: {
  user: AuthUser | null;
  configured: boolean;
  syncStatus: CloudSyncStatus;
  syncError: string | null;
  lastSyncedAt: number | null;
  onSync: () => void;
  aiSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  aiSyncError: string | null;
  onAiSync: () => void;
  aiSignedIn: boolean;
  pwa: PwaState;
  section?: 'overview' | 'ai';
  returnTo?: string;
  action?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeAi = getActiveAiConfig();
  const activeAiLabel =
    activeAi.connected && activeAi.provider
      ? `${getAiProvider(activeAi.provider).label} · ${activeAi.model}`
      : 'AI-провайдер не подключён';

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
    <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <a
        href="#/"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
      >
        <ArrowLeftIcon className="h-3.5 w-3.5" />
        Все курсы
      </a>

      <h1 className="mt-4 font-display text-4xl tracking-tight sm:text-5xl">Аккаунт</h1>

      <nav aria-label="Разделы аккаунта" className="mt-5 flex flex-wrap gap-2 border-b border-line pb-3">
        <a
          href="#/account"
          aria-current={section === 'overview' ? 'page' : undefined}
          className={[
            'inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
            section === 'overview'
              ? 'bg-accent-soft font-medium text-accent'
              : 'text-muted hover:bg-paper hover:text-ink',
          ].join(' ')}
        >
          Профиль и синхронизация
        </a>
        <a
          href="#/account/ai"
          aria-current={section === 'ai' ? 'page' : undefined}
          className={[
            'inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
            section === 'ai'
              ? 'bg-accent-soft font-medium text-accent'
              : 'text-muted hover:bg-paper hover:text-ink',
          ].join(' ')}
        >
          AI-провайдеры
        </a>
        <a
          href="#/settings?section=backup"
          className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Резервные копии
        </a>
        <a
          href="#/settings"
          className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Все настройки
        </a>
      </nav>

      {section === 'ai' ? (
        <div className="mt-6">
          <AiProvidersSection
            returnTo={returnTo}
            action={action}
            syncStatus={aiSyncStatus}
            syncError={aiSyncError}
            onSync={onAiSync}
            signedIn={aiSignedIn}
          />
        </div>
      ) : !configured ? (
        <div className="mt-8">
          <AuthSetupCard />
        </div>
      ) : !user ? (
        <section className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="font-display text-xl">Вы не вошли</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Войдите, чтобы синхронизировать курсы, прогресс, заметки и расписание между
            устройствами. Без входа библиотека продолжит храниться только в этом браузере.
          </p>
          <a
            href="#/login"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
          >
            Войти
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </a>
          {detectStandalone() && (
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Вы в установленном приложении: входите по паролю — он работает здесь же и не требует
              писем.
            </p>
          )}
        </section>
      ) : (
        <div className="mt-8 space-y-5">
          <section className="rounded-xl border border-accent/30 bg-accent-soft/30 p-5 sm:p-6">
            <p className="text-[10px] text-accent">Вы вошли</p>
            <h2 className="mt-1 break-all font-display text-xl">{user.email || 'Без почты'}</h2>
            <dl className="mt-4 space-y-2 text-xs">
              <div className="flex flex-wrap gap-2">
                <dt className="text-muted">ID пользователя</dt>
                <dd className="break-all font-mono text-ink">{user.id}</dd>
              </div>
            </dl>
          </section>

          <PasswordCard />

          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg">Синхронизация</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Синхронизируются курсы, сроки, отметки и результаты тестов, заметки, собственные блоки
              и расписание. Изменения отправляются после сохранения и при возвращении в приложение.
            </p>
            <p aria-live="polite" className="mt-3 text-xs text-muted">
              {syncStatus === 'syncing' && 'Синхронизируем…'}
              {syncStatus === 'synced' &&
                `Синхронизировано${lastSyncedAt ? `: ${new Date(lastSyncedAt).toLocaleString('ru-RU')}` : ''}.`}
              {syncStatus === 'conflict' &&
                'Остальное синхронизировано; для спорных записей выберите версию в окне выбора.'}
              {syncStatus === 'error' && 'Не удалось синхронизировать изменения.'}
              {syncStatus === 'idle' && 'Синхронизация начнётся автоматически.'}
            </p>
            {syncError && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
              >
                {syncError}
              </p>
            )}
            <button
              type="button"
              onClick={onSync}
              disabled={syncStatus === 'syncing'}
              className="mt-4 rounded-lg border border-line px-4 py-2 text-sm text-ink transition hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {syncStatus === 'syncing' ? 'Синхронизируем…' : 'Синхронизировать сейчас'}
            </button>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Ключи AI-провайдеров сохраняются в браузере. Если отмечено «Запомнить», они шифруются в базе через Supabase Vault и синхронизируются между устройствами вашего аккаунта. Не сохраняйте ключ на общем компьютере.
            </p>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg">Сессия</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Сессия хранится в этом браузере. Выход завершает её, очищает локальные AI-ключи и историю чатов; библиотека остаётся на
              месте.
            </p>
            {error && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
              >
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

          <p className="text-xs leading-relaxed text-muted">
            Выход завершает сессию и очищает локальные AI-ключи и историю чатов, но не удаляет облачные данные или локальную библиотеку.
          </p>
        </div>
      )}

      {section !== 'ai' && (
        <section className="mt-5 rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="font-display text-lg">AI-провайдеры</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Один активный провайдер используется для генерации курсов, материалов уроков и
            AI-ассистента. Запомненный ключ хранится в браузере, а в базе — в зашифрованном виде и синхронизируется между устройствами вашего аккаунта.
          </p>
          <p className="mt-3 break-words text-xs text-muted">{activeAiLabel}</p>
          <a
            href="#/account/ai"
            className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Открыть настройки AI
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </a>
        </section>
      )}

      <section className="mt-5 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-lg">Помощь и обучение</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Короткий чеклист освоения поинтера, повторный запуск обучения и ответы о хранении
          данных.
        </p>
        <a
          href="#/help"
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Открыть раздел «Помощь»
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </a>
      </section>

      <div className="mt-5">
        <InstallCard pwa={pwa} />
      </div>
    </div>
  );
}
