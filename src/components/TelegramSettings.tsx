import { useCallback, useEffect, useState } from 'react';
import type { AuthUser } from '../lib/auth';
import {
  browserTimeZone,
  createTelegramLinkToken,
  loadTelegramSubscription,
  notifyTelegramChanged,
  telegramBotLink,
  telegramBotUsername,
  unlinkTelegram,
  updateTelegramSettings,
  type TelegramSubscription,
} from '../lib/telegram';

export function TelegramSettings({
  user,
  configured,
}: {
  user: AuthUser | null;
  configured: boolean;
}) {
  const [subscription, setSubscription] = useState<TelegramSubscription | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ token: string; url: string | null; expiresAt: string } | null>(
    null,
  );
  const [enabled, setEnabled] = useState(true);
  const [timezone, setTimezone] = useState(() => browserTimeZone());
  const [morningTime, setMorningTime] = useState('09:00');
  const [eveningTime, setEveningTime] = useState('21:00');
  const [saved, setSaved] = useState(false);
  const botUsername = telegramBotUsername();

  const reload = useCallback(async () => {
    if (!user) {
      setSubscription(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await loadTelegramSubscription();
      setSubscription(next);
      setEnabled(next.enabled);
      setTimezone(next.linked ? next.timezone : browserTimeZone());
      setMorningTime(next.morningTime);
      setEveningTime(next.eveningTime);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось проверить подключение Telegram.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setLink(null);
    setSaved(false);
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!user || subscription?.linked) return;
    const onResume = () => void reload();
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
    return () => {
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
    };
  }, [user, subscription?.linked, reload]);

  async function handleCreateLink() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const token = await createTelegramLinkToken();
      setLink({
        token: token.token,
        url: telegramBotLink(token.token),
        expiresAt: token.expiresAt,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось создать ссылку для Telegram.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const next = await updateTelegramSettings({
        enabled,
        timezone: timezone.trim(),
        morningTime,
        eveningTime,
      });
      setSubscription(next);
      applySubscription(next);
      setSaved(true);
      notifyTelegramChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить настройки Telegram.');
    } finally {
      setBusy(false);
    }
  }

  function applySubscription(next: TelegramSubscription) {
    setEnabled(next.enabled);
    setTimezone(next.timezone);
    setMorningTime(next.morningTime);
    setEveningTime(next.eveningTime);
  }

  async function handleUnlink() {
    if (!window.confirm('Отвязать Telegram? Напоминания перестанут приходить.')) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await unlinkTelegram();
      setLink(null);
      setSubscription({
        linked: false,
        enabled: false,
        timezone: browserTimeZone(),
        morningTime: '09:00',
        eveningTime: '21:00',
      });
      setEnabled(false);
      setTimezone(browserTimeZone());
      setMorningTime('09:00');
      setEveningTime('21:00');
      notifyTelegramChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось отвязать Telegram.');
    } finally {
      setBusy(false);
    }
  }

  if (!configured) {
    return (
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-xl">Telegram-уведомления</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          В этой сборке не настроены аккаунты Supabase. Telegram-уведомления доступны только
          авторизованным пользователям.
        </p>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-xl">Telegram-уведомления</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Войдите в аккаунт, чтобы привязать Telegram и получать план занятий и итоги дня.
        </p>
        <a
          href="#/login"
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
        >
          Войти
        </a>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-xl">Уведомления в Telegram</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Утренний план на сегодня и вечерний итог дня. В Telegram отправляются названия уроков,
          длительность и навыки; заметки и материалы уроков не отправляются.
        </p>
        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
          >
            {error}
          </p>
        )}
        {loading && !subscription ? (
          <p role="status" className="mt-4 text-sm text-muted">
            Проверяем подключение Telegram…
          </p>
        ) : subscription?.linked ? (
          <div className="mt-4 space-y-4">
            <p className="inline-flex rounded-full border border-accent/30 bg-accent-soft/40 px-3 py-1 text-xs font-medium text-accent">
              Telegram привязан
            </p>
            <label className="flex items-start gap-3 rounded-lg border border-line bg-paper/50 p-3 text-sm">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => {
                  setEnabled(event.target.checked);
                  setSaved(false);
                }}
                className="mt-0.5 h-4 w-4 rounded border-line accent-[var(--color-accent)]"
              />
              <span>
                <span className="block font-medium text-ink">Присылать напоминания</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  Утренний план и вечерний итог по расписанию.
                </span>
              </span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-muted">
                Часовой пояс
                <input
                  value={timezone}
                  onChange={(event) => {
                    setTimezone(event.target.value);
                    setSaved(false);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => {
                    setTimezone(browserTimeZone());
                    setSaved(false);
                  }}
                  className="inline-flex min-h-10 items-center rounded-lg border border-line px-3 py-2 text-xs text-muted transition hover:border-accent/40 hover:text-ink"
                >
                  Подставить мой часовой пояс
                </button>
              </div>
              <label className="block text-xs text-muted">
                Утренний план
                <input
                  type="time"
                  value={morningTime}
                  onChange={(event) => {
                    setMorningTime(event.target.value);
                    setSaved(false);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </label>
              <label className="block text-xs text-muted">
                Вечерний итог
                <input
                  type="time"
                  value={eveningTime}
                  onChange={(event) => {
                    setEveningTime(event.target.value);
                    setSaved(false);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-line bg-paper/60 px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={busy}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? 'Сохраняем…' : 'Сохранить'}
              </button>
              <button
                type="button"
                onClick={handleUnlink}
                disabled={busy}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-danger/40 px-4 py-2 text-sm text-danger transition hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Отвязать Telegram
              </button>
              {saved && (
                <span role="status" className="text-xs font-medium text-accent">
                  Настройки сохранены
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="text-sm leading-relaxed text-muted">
              Telegram ещё не привязан. Создайте одноразовую ссылку и откройте бота — она действует
              10 минут.
            </p>
            {link && (
              <div className="space-y-2 rounded-xl border border-accent/30 bg-accent-soft/25 p-4">
                {link.url && (
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong"
                  >
                    Открыть бота и привязать
                  </a>
                )}
                <p className="text-xs leading-relaxed text-muted">
                  {link.url
                    ? 'Если ссылка не открылась, отправьте боту команду:'
                    : 'Отправьте боту команду в Telegram:'}
                </p>
                <code className="block break-all rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink">
                  /start {link.token}
                </code>
                {!botUsername && (
                  <p className="text-xs leading-relaxed text-muted">
                    Имя бота не задано в этой сборке — команду можно отправить уже подключённому
                    боту.
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCreateLink}
                disabled={busy}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? 'Создаём…' : link ? 'Создать новую ссылку' : 'Получить ссылку для привязки'}
              </button>
              <button
                type="button"
                onClick={() => void reload()}
                disabled={loading || busy}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:border-accent/40 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
              >
                Проверить привязку
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
