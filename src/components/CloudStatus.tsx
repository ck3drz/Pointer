import { useEffect, useId, useRef, useState } from 'react';
import type { AuthUser } from '../lib/auth';
import type { CloudSyncStatus } from '../lib/useCloudSync';
import { formatSyncMoment, type CloudIndicatorKind } from '../lib/syncStatus';
import { resolveStorageStatus } from '../lib/storageStatus';
import { ArrowRightIcon, CloseIcon, DownloadIcon } from './Icons';

function CloudIcon({ kind, className }: { kind: CloudIndicatorKind; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M7.5 18.5h9.2a3.8 3.8 0 0 0 .6-7.55A5.8 5.8 0 0 0 6.1 9.2a4.7 4.7 0 0 0 1.4 9.3Z" />
      {kind === 'synced' && <path d="m9.5 13.7 1.7 1.7 3.3-3.6" />}
      {kind === 'syncing' && (
        <>
          <path d="M9.8 14a2.4 2.4 0 0 1 4.2-1.2" />
          <path d="M14 11.3v1.5h-1.5" />
        </>
      )}
      {kind === 'offline' && <path d="m4 4 16 16" />}
      {kind === 'error' && (
        <>
          <path d="M12 11.2v3.2" />
          <path d="M12 16.6h.01" />
        </>
      )}
      {kind === 'conflict' && (
        <>
          <path d="m10.2 12.2 3.6 3.6" />
          <path d="m13.8 12.2-3.6 3.6" />
        </>
      )}
      {kind === 'guest' && <circle cx="12" cy="14" r="1.1" fill="currentColor" stroke="none" />}
      {kind === 'pending' && (
        <>
          <circle cx="12" cy="14" r="2.5" />
          <path d="M12 12.9V14l.9.6" />
        </>
      )}
    </svg>
  );
}

function toneClass(kind: CloudIndicatorKind): string {
  if (kind === 'error' || kind === 'conflict') return 'text-danger';
  if (kind === 'synced' || kind === 'syncing') return 'text-accent';
  return 'text-muted';
}

export interface CloudStatusProps {
  user: AuthUser | null;
  authEnabled: boolean;
  status: CloudSyncStatus;
  /** Технический текст ошибки остаётся в аккаунте и не показывается по умолчанию. */
  error?: string | null;
  lastSyncedAt?: number | null;
  lastLocalSavedAt?: number | null;
  localStorageError?: string | null;
  pendingChanges?: boolean;
  offline: boolean;
  /** Один раз показывает, что облачный индикатор можно открыть. */
  training?: boolean;
  onInspect?: () => void;
  onRetry?: () => void;
  onDownloadBackup?: () => void;
  /** Позиция и ширина раскрывающейся панели в конкретном контейнере. */
  panelClassName?: string;
}

const DEFAULT_PANEL_CLASS = 'right-0 w-80 max-w-[calc(100vw-2rem)]';

export function CloudStatus({
  user,
  authEnabled,
  status,
  lastSyncedAt = null,
  lastLocalSavedAt = null,
  localStorageError = null,
  pendingChanges = false,
  offline,
  training = false,
  onInspect,
  onRetry,
  onDownloadBackup,
  panelClassName = DEFAULT_PANEL_CLASS,
}: CloudStatusProps) {
  const [open, setOpen] = useState(false);
  const [openedWithTraining, setOpenedWithTraining] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [user]);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const storageView = resolveStorageStatus({
    signedIn: Boolean(user),
    authEnabled,
    offline,
    cloudStatus: status,
    pendingChanges,
    lastLocalSavedAt,
    lastSyncedAt,
    localSaveError: localStorageError,
    now,
  });
  const kind: CloudIndicatorKind =
    storageView.status === 'error'
      ? 'error'
      : offline
        ? 'offline'
        : storageView.status === 'local-only'
          ? 'guest'
          : storageView.status === 'local-saved'
            ? 'pending'
            : storageView.status === 'offline-pending'
              ? 'offline'
              : storageView.status;
  const lastSyncText = lastSyncedAt === null ? null : formatSyncMoment(lastSyncedAt, now);
  const view = {
    kind,
    label: storageView.label,
    accessibleLabel: storageView.accessibleLabel,
    lastSyncText,
  };
  const buttonLabel = training
    ? `${view.accessibleLabel}. Есть подсказка обучения`
    : view.accessibleLabel;

  const panel = (() => {
    switch (kind) {
      case 'offline':
        return {
          title: 'Офлайн-режим',
          body: `Локальные изменения не потеряются и будут отправлены, когда соединение восстановится. ${storageView.where}`,
        };
      case 'error':
        return {
          title: 'Ошибка синхронизации',
          body: `${storageView.where} Изменения сохранены локально и не потеряются. Повторите попытку, когда соединение восстановится.`,
        };
      case 'conflict':
        return {
          title: 'Нужно выбрать версию',
          body: 'Остальные данные синхронизированы и сохранены на этом устройстве. Для спорных записей выберите версию в окне выбора.',
        };
      case 'syncing':
        return {
          title: 'Синхронизация',
          body: 'Отправляем изменения в аккаунт…',
        };
      case 'pending':
        return {
          title: storageView.status === 'local-saved' ? 'Сохранено локально' : 'Ожидает отправки',
          body:
            storageView.status === 'local-saved'
              ? `${storageView.where} ${storageView.queueText}`
              : 'Есть неотправленные изменения. Они сохранены локально и будут отправлены в аккаунт автоматически.',
        };
      case 'synced':
        return {
          title: 'Синхронизация',
          body: lastSyncText
            ? `Синхронизировано ${lastSyncText}. Все изменения сохранены в аккаунте и на этом устройстве.`
            : 'Все изменения сохранены в аккаунте и на этом устройстве.',
        };
      default:
        return {
          title: 'Гостевой режим',
          body: 'Курс, прогресс и заметки сохраняются в этом браузере. Войдите, чтобы синхронизировать их между устройствами.',
        };
    }
  })();

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setNow(Date.now());
      setOpenedWithTraining(training);
      onInspect?.();
    }
  }

  function close() {
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={buttonLabel}
        title={buttonLabel}
        className="relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-xs text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 lg:w-52 lg:justify-start lg:px-3"
      >
        <CloudIcon kind={view.kind} className={`h-4 w-4 shrink-0 ${toneClass(view.kind)}`} />
        <span className="hidden min-w-0 truncate lg:inline">{view.label}</span>
        {training && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-surface"
          />
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Статус синхронизации"
          className={`absolute top-full z-50 mt-2 rounded-xl border border-line bg-surface p-4 shadow-[0_12px_32px_-16px_rgba(17,17,17,0.35)] ${panelClassName}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {openedWithTraining && (
                <p className="text-[10px] font-medium text-accent">Подсказка обучения</p>
              )}
              <p className="font-display text-base leading-snug text-ink">{panel.title}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              aria-label="Закрыть статус синхронизации"
              className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">{panel.body}</p>
          <dl className="mt-3 space-y-1.5 text-xs leading-relaxed text-muted">
            <div>
              <dt className="inline text-muted">Где сохранено: </dt>
              <dd className="inline text-ink">{storageView.where}</dd>
            </div>
            <div>
              <dt className="inline text-muted">Очередь: </dt>
              <dd className="inline text-ink">{storageView.queueText}</dd>
            </div>
            <div>
              <dt className="inline text-muted">Последнее локальное сохранение: </dt>
              <dd className="inline text-ink">{storageView.lastSavedText}</dd>
            </div>
          </dl>
          {view.kind !== 'synced' &&
            view.kind !== 'guest' &&
            user &&
            (view.lastSyncText ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Последняя синхронизация:{' '}
                <span className="text-ink">{view.lastSyncText}</span>
              </p>
            ) : view.kind === 'offline' ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Последняя синхронизация:{' '}
                <span className="text-ink">ещё не выполнялась</span>
              </p>
            ) : null)}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {view.kind === 'synced' && (
              <a
                href="#/account"
                onClick={close}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Управление синхронизацией
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            )}
            {view.kind === 'conflict' && authEnabled && (
              <a
                href="#/account"
                onClick={close}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Открыть аккаунт
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            )}
            {view.kind === 'error' && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                Повторить
              </button>
            )}
            {(view.kind === 'pending' || view.kind === 'error' || view.kind === 'offline' || view.kind === 'conflict') &&
              onRetry &&
              view.kind !== 'error' && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  Синхронизировать сейчас
                </button>
              )}
            {onDownloadBackup && (
              <button
                type="button"
                onClick={onDownloadBackup}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Скачать резервную копию
              </button>
            )}
            <a
              href="#/settings?section=backup"
              onClick={close}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Восстановить из копии
            </a>
            {view.kind === 'guest' && authEnabled && (
              <a
                href="#/login"
                onClick={close}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                Войти
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            )}
            {view.kind === 'guest' && !authEnabled && (
              <span className="text-[11px] leading-relaxed text-muted">
                Аккаунты в этой сборке не настроены.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
