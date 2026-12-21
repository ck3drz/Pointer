import { useState, type FormEvent } from 'react';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  signInWithPassword,
  signUpWithPassword,
  validatePassword,
} from '../lib/auth';

type Mode = 'signin' | 'signup';

/**
 * Основной вход: почта и пароль. Работает без писем, поэтому одинаково
 * подходит для браузера и установленного приложения.
 */
export function PasswordLoginForm() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirm('');
    setShowPassword(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const problem = validatePassword(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (mode === 'signup' && password !== confirm) {
      setError('Пароли не совпадают.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const result = await signUpWithPassword(email, password);
        if (result.needsConfirmation) {
          setNotice(
            'Аккаунт создан, но проект Supabase требует подтверждения почты. Включите Confirm email = off в Authentication → Providers → Email или подтвердите адрес по письму.',
          );
        }
      } else {
        await signInWithPassword(email, password);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block text-sm">
          <span className="text-xs text-muted">Почта</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none transition focus:border-accent"
          />
        </label>

        <label className="block text-sm">
          <span className="text-xs text-muted">Пароль</span>
          <span className="relative mt-1 block">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={mode === 'signup' ? `Не короче ${MIN_PASSWORD_LENGTH} символов` : '••••••••'}
              className="w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 pr-20 text-sm outline-none transition focus:border-accent"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute inset-y-0 right-2 my-auto h-7 rounded-md px-2 text-[11px] text-muted transition hover:text-ink"
            >
              {showPassword ? 'Скрыть' : 'Показать'}
            </button>
          </span>
        </label>

        {mode === 'signup' && (
          <label className="block text-sm">
            <span className="text-xs text-muted">Повторите пароль</span>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none transition focus:border-accent"
            />
          </label>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? 'Проверяем…' : mode === 'signup' ? 'Создать аккаунт' : 'Войти'}
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => switchMode(mode === 'signup' ? 'signin' : 'signup')}
            className="text-accent transition hover:underline"
          >
            {mode === 'signup' ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Создать'}
          </button>

          {mode === 'signin' && (
            <details className="text-muted">
              <summary className="cursor-pointer transition hover:text-ink">
                Забыли пароль?
              </summary>
              <p className="mt-2 max-w-xs text-[11px] leading-relaxed">
                Восстановление идёт письмом, а оно уходит только при настроенном SMTP. Сохраните
                пароль в менеджере паролей: локальные курсы в этом браузере останутся в любом
                случае.
              </p>
            </details>
          )}
        </div>

        {mode === 'signup' && (
          <p className="text-[11px] leading-relaxed text-muted">
            Проверьте адрес: если в нём опечатка и нет своего SMTP, войти в этот аккаунт будет
            нельзя. Пароль должен быть не короче {MIN_PASSWORD_LENGTH} символов.
          </p>
        )}
      </form>

      {notice && (
        <p
          role="status"
          className="mt-3 rounded-xl border border-accent/30 bg-accent-soft/40 px-3.5 py-2.5 text-sm leading-relaxed text-ink"
        >
          {notice}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
        >
          {error}
        </p>
      )}
    </div>
  );
}
