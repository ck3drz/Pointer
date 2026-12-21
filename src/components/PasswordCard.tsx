import { useState, type FormEvent } from 'react';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, updatePassword, validatePassword } from '../lib/auth';

/**
 * Пароль для уже вошедшего пользователя. Нужен тем, кто пришёл по ссылке
 * из письма: после этого в установленное приложение можно входить без почты.
 */
export function PasswordCard() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(false);

    const problem = validatePassword(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirm) {
      setError('Пароли не совпадают.');
      return;
    }

    setBusy(true);
    try {
      await updatePassword(password);
      setPassword('');
      setConfirm('');
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-xl">Пароль</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Пароль позволяет входить в установленное приложение без писем. Если вы входили по ссылке,
        задайте его здесь — остальные данные и прогресс останутся на месте.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-xs text-muted">Новый пароль</span>
            <input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={`Не короче ${MIN_PASSWORD_LENGTH} символов`}
              className="mt-1 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none transition focus:border-accent"
            />
          </label>
          <label className="block text-sm">
            <span className="text-xs text-muted">Повторите пароль</span>
            <input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-sm outline-none transition focus:border-accent"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? 'Сохраняем…' : 'Сохранить пароль'}
        </button>
      </form>

      {done && (
        <p
          role="status"
          className="mt-3 rounded-xl border border-accent/30 bg-accent-soft/40 px-3.5 py-2.5 text-sm text-ink"
        >
          Пароль сохранён. Теперь им можно входить в приложении.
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

      <p className="mt-3 text-[11px] leading-relaxed text-muted">
        Сброс забытого пароля приходит письмом. Пока в проекте Supabase нет своего SMTP, письмо
        может не дойти — сохраните пароль в менеджере паролей.
      </p>
    </section>
  );
}
