import { useRef, useState, type KeyboardEvent } from 'react';
import { AUTH_ERROR_KEY, signInWithGoogle, signOut } from '../lib/auth';
import { currentRedirectTo } from '../lib/supabase';
import type { AuthUser } from '../lib/auth';
import { detectStandalone } from '../lib/pwa';
import { AuthSetupCard } from '../components/AuthSetupCard';
import { LinkLoginForm } from '../components/LinkLoginForm';
import { PasswordLoginForm } from '../components/PasswordLoginForm';
import { ArrowLeftIcon, ArrowRightIcon } from '../components/Icons';

type Tab = 'password' | 'link';

function takeStoredError(): string | null {
  try {
    const stored = window.sessionStorage.getItem(AUTH_ERROR_KEY);
    if (stored) window.sessionStorage.removeItem(AUTH_ERROR_KEY);
    return stored;
  } catch {
    return null;
  }
}

export function LoginView({ user, configured }: { user: AuthUser | null; configured: boolean }) {
  const [tab, setTab] = useState<Tab>('password');
  const [error, setError] = useState<string | null>(takeStoredError);
  const [googleBusy, setGoogleBusy] = useState(false);
  const standalone = detectStandalone();
  const passwordTab = useRef<HTMLButtonElement>(null);
  const linkTab = useRef<HTMLButtonElement>(null);

  function switchTab(next: Tab, focus = false) {
    setTab(next);
    if (focus) (next === 'password' ? passwordTab : linkTab).current?.focus();
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    switchTab(tab === 'password' ? 'link' : 'password', true);
  }

  async function handleGoogle() {
    setError(null);
    setGoogleBusy(true);
    try {
      await signInWithGoogle(currentRedirectTo());
    } catch (cause) {
      setGoogleBusy(false);
      setError(cause instanceof Error ? cause.message : String(cause));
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

      <h1 className="mt-4 font-display text-4xl tracking-tight sm:text-5xl">Вход</h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
        Аккаунт синхронизирует курсы, прогресс, заметки и расписание между устройствами. Без входа
        библиотека по-прежнему хранится только в этом браузере.
      </p>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_0.9fr]">
        {!configured ? (
          <AuthSetupCard />
        ) : user ? (
          <section className="rounded-xl border border-accent/30 bg-accent-soft/30 p-5 sm:p-6">
            <p className="text-[10px] text-accent">Вы вошли</p>
            <h2 className="mt-1 break-all font-display text-xl">{user.email || user.id}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Курсы синхронизируются с этим аккаунтом. Состояние синхронизации и конфликты можно
              посмотреть на странице аккаунта.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href="#/account"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
              >
                Аккаунт
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={() => {
                  void signOut().catch((cause: unknown) =>
                    setError(cause instanceof Error ? cause.message : String(cause)),
                  );
                }}
                className="rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:border-danger/50 hover:text-danger"
              >
                Выйти
              </button>
            </div>
          </section>
        ) : (
          <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
            <div
              role="tablist"
              aria-label="Способ входа"
              className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-paper p-1 text-xs"
            >
              <button
                type="button"
                role="tab"
                id="tab-password"
                aria-selected={tab === 'password'}
                aria-controls="panel-password"
                tabIndex={tab === 'password' ? 0 : -1}
                ref={passwordTab}
                onClick={() => switchTab('password')}
                onKeyDown={handleTabKey}
                className={
                  tab === 'password'
                    ? 'rounded-lg bg-surface px-3 py-2 font-medium text-ink shadow-sm'
                    : 'rounded-lg px-3 py-2 text-muted transition hover:text-ink'
                }
              >
                Пароль
              </button>
              <button
                type="button"
                role="tab"
                id="tab-link"
                aria-selected={tab === 'link'}
                aria-controls="panel-link"
                tabIndex={tab === 'link' ? 0 : -1}
                ref={linkTab}
                onClick={() => switchTab('link')}
                onKeyDown={handleTabKey}
                className={
                  tab === 'link'
                    ? 'rounded-lg bg-surface px-3 py-2 font-medium text-ink shadow-sm'
                    : 'rounded-lg px-3 py-2 text-muted transition hover:text-ink'
                }
              >
                Ссылка из письма
              </button>
            </div>

            <div
              role="tabpanel"
              id="panel-password"
              aria-labelledby="tab-password"
              hidden={tab !== 'password'}
            >
              {standalone && (
                <p className="mb-4 rounded-xl border border-accent/30 bg-accent-soft/30 px-3.5 py-2.5 text-xs leading-relaxed text-ink">
                  Вы в установленном приложении: вход по паролю работает здесь же и не требует
                  писем.
                </p>
              )}
              <PasswordLoginForm />
            </div>

            <div
              role="tabpanel"
              id="panel-link"
              aria-labelledby="tab-link"
              hidden={tab !== 'link'}
            >
              <LinkLoginForm standalone={standalone} />
            </div>

            {error && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
              >
                {error}
              </p>
            )}

            <div className="my-4 flex items-center gap-3 text-[10px] text-muted">
              <span className="h-px flex-1 bg-line" />
              или
              <span className="h-px flex-1 bg-line" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={googleBusy}
              className="w-full rounded-lg border border-line bg-paper px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {googleBusy ? 'Открываем Google…' : 'Войти через Google'}
            </button>

            {standalone && (
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                Google откроется в браузере: сессия появится в Safari, а не в приложении. Для
                установленного приложения используйте пароль.
              </p>
            )}

            <p className="mt-4 text-xs leading-relaxed text-muted">
              Запомненный ключ AI-провайдера синхронизируется через аккаунт в зашифрованном виде; без «Запомнить» остаётся только в этой вкладке.
            </p>
          </section>
        )}

        <aside className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg">Что будет дальше</h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
              <li>Вход по паролю, по ссылке из письма или через Google.</li>
              <li>Сессия хранится в браузере и переживает перезагрузку.</li>
              <li>Курсы, прогресс, заметки и расписание синхронизируются через Supabase.</li>
              <li>Без аккаунта всё работает локально, как раньше.</li>
            </ul>
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg">Приватность</h2>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Данные аккаунта хранятся в Supabase и защищены RLS, пароли хэширует Supabase Auth. Гостевая библиотека остаётся на
              устройстве; запомненный ключ AI-провайдера синхронизируется через ваш аккаунт в зашифрованном виде.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
