import type { StorageLike } from './store';
import type { CloudSyncStatus } from './syncStatus';
import { formatSyncMoment, formatSyncRelative } from './syncStatus';

export const LAST_LOCAL_SAVE_KEY = 'pointer/storage/last-saved/v1';

export type StorageStatusKind =
  | 'local-only'
  | 'local-saved'
  | 'offline-pending'
  | 'syncing'
  | 'synced'
  | 'conflict'
  | 'error';

export interface StorageStatusInput {
  signedIn: boolean;
  authEnabled?: boolean;
  offline: boolean;
  cloudStatus: CloudSyncStatus;
  pendingChanges: boolean;
  lastLocalSavedAt: number | null;
  lastSyncedAt: number | null;
  localSaveError?: string | null;
  now?: number;
}

export interface StorageStatusView {
  status: StorageStatusKind;
  label: string;
  where: string;
  lastSavedText: string;
  queueText: string;
  action: string | null;
  requiresSignIn: boolean;
  canRetry: boolean;
  accessibleLabel: string;
}

export function readLastLocalSave(storage?: StorageLike): number | null {
  try {
    const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
    if (!target) return null;
    const raw = target.getItem(LAST_LOCAL_SAVE_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeLastLocalSave(timestamp: number, storage?: StorageLike): void {
  try {
    const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
    target?.setItem(LAST_LOCAL_SAVE_KEY, String(timestamp));
  } catch {
    // Приватный режим может запретить запись — статус просто не запомнится между перезагрузками.
  }
}

/** Единая модель состояния хранения: локальная копия, очередь и подтверждённое облако. */
export function resolveStorageStatus(input: StorageStatusInput): StorageStatusView {
  const {
    signedIn,
    authEnabled = true,
    offline,
    cloudStatus,
    pendingChanges,
    lastLocalSavedAt,
    lastSyncedAt,
  } = input;
  const now = input.now ?? Date.now();
  const lastSavedText = lastLocalSavedAt
    ? formatSyncRelative(lastLocalSavedAt, now)
    : 'ещё не выполнялось';
  const lastSyncText = lastSyncedAt ? formatSyncMoment(lastSyncedAt, now) : null;
  const queueText = pendingChanges
    ? signedIn
      ? 'Есть неотправленные изменения — они сохранены локально и ждут отправки.'
      : 'Очередь синхронизации недоступна без входа.'
    : 'Очереди офлайн-изменений нет.';
  const requiresSignIn = !signedIn && authEnabled !== false;

  if (input.localSaveError) {
    return {
      status: 'error',
      label: 'Ошибка локального сохранения',
      where: 'Изменения не удалось записать в хранилище этого браузера.',
      lastSavedText,
      queueText,
      action: 'Проверьте доступ к хранилищу браузера и повторите действие.',
      requiresSignIn,
      canRetry: false,
      accessibleLabel:
        'Статус хранения: ошибка локального сохранения. Изменения не записаны на устройство',
    };
  }

  if (!signedIn) {
    return {
      status: 'local-only',
      label: offline ? 'Офлайн-режим' : 'Только на этом устройстве',
      where: offline
        ? 'Данные сохранены в этом браузере; сети нет, поэтому синхронизация не выполняется.'
        : 'Курсы, прогресс и заметки сохраняются в этом браузере.',
      lastSavedText,
      queueText,
      action: requiresSignIn ? 'Войдите, чтобы синхронизировать данные между устройствами.' : null,
      requiresSignIn,
      canRetry: false,
      accessibleLabel: offline
        ? 'Статус синхронизации: офлайн-режим. Изменения сохраняются локально'
        : 'Статус синхронизации: только на этом устройстве',
    };
  }

  if (offline) {
    if (pendingChanges) {
      return {
        status: 'offline-pending',
        label: 'Офлайн · ждёт отправки',
        where: 'Изменения сохранены на этом устройстве и ждут сети для отправки в аккаунт.',
        lastSavedText,
        queueText,
        action: 'Подключитесь к сети — синхронизация запустится автоматически.',
        requiresSignIn: false,
        canRetry: false,
        accessibleLabel: 'Статус синхронизации: офлайн-режим. Изменения сохраняются локально',
      };
    }
    return {
      status: 'local-saved',
      label: 'Сохранено локально · офлайн',
      where: lastSyncText
        ? `Данные сохранены на этом устройстве. В аккаунте подтверждено: ${lastSyncText}.`
        : 'Данные сохранены на этом устройстве; облачная копия пока не подтверждена.',
      lastSavedText,
      queueText,
      action: null,
      requiresSignIn: false,
      canRetry: false,
      accessibleLabel: 'Статус синхронизации: офлайн-режим. Изменения сохраняются локально',
    };
  }

  if (cloudStatus === 'conflict') {
    return {
      status: 'conflict',
      label: 'Нужно выбрать версию',
      where: 'Локальные данные сохранены; для спорных записей нужно выбрать версию.',
      lastSavedText,
      queueText,
      action: 'Откройте выбор версии в окне конфликтов.',
      requiresSignIn: false,
      canRetry: false,
      accessibleLabel:
        'Статус синхронизации: конфликт изменений. Нужно выбрать версию данных',
    };
  }

  if (cloudStatus === 'error') {
    return {
      status: 'error',
      label: 'Ошибка синхронизации',
      where: lastSyncText
        ? `Данные сохранены на этом устройстве. Последняя подтверждённая синхронизация: ${lastSyncText}.`
        : 'Данные сохранены на этом устройстве; облако пока недоступно.',
      lastSavedText,
      queueText,
      action: 'Повторите синхронизацию, когда соединение восстановится.',
      requiresSignIn: false,
      canRetry: true,
      accessibleLabel:
        'Статус синхронизации: ошибка синхронизации. Изменения сохранены локально',
    };
  }

  if (cloudStatus === 'syncing') {
    return {
      status: 'syncing',
      label: 'Синхронизация…',
      where: 'Изменения уже сохранены на этом устройстве и отправляются в аккаунт.',
      lastSavedText,
      queueText,
      action: null,
      requiresSignIn: false,
      canRetry: false,
      accessibleLabel: 'Статус синхронизации: идёт синхронизация',
    };
  }

  if (cloudStatus === 'synced' && !pendingChanges) {
    return {
      status: 'synced',
      label: lastSyncText ? `Синхронизировано · ${formatSyncRelative(lastSyncedAt ?? now, now)}` : 'Синхронизировано',
      where: lastSyncText
        ? `Сохранено в аккаунте и на этом устройстве. Последняя синхронизация: ${lastSyncText}.`
        : 'Все изменения сохранены в аккаунте и на этом устройстве.',
      lastSavedText,
      queueText,
      action: null,
      requiresSignIn: false,
      canRetry: false,
      accessibleLabel: lastSyncText
        ? `Статус синхронизации: синхронизировано. Последняя синхронизация ${formatSyncRelative(lastSyncedAt ?? now, now)}`
        : 'Статус синхронизации: синхронизировано. Все изменения сохранены',
    };
  }

  return {
    status: 'local-saved',
    label: 'Сохранено локально',
    where: 'Изменения записаны на этом устройстве и ещё не подтверждены в аккаунте.',
    lastSavedText,
    queueText,
    action: pendingChanges ? 'Синхронизировать сейчас' : 'Подождите немного — синхронизация скоро начнётся.',
    requiresSignIn: false,
    canRetry: pendingChanges,
    accessibleLabel: 'Статус синхронизации: сохранено локально, ожидает подтверждения',
  };
}
