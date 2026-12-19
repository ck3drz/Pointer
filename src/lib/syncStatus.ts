export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'error';

export type CloudIndicatorKind =
  | 'guest'
  | 'offline'
  | 'syncing'
  | 'synced'
  | 'pending'
  | 'error'
  | 'conflict';

export interface CloudIndicatorInput {
  signedIn: boolean;
  offline: boolean;
  status: CloudSyncStatus;
  pendingChanges: boolean;
  lastSyncedAt: number | null;
  now?: number;
}

export interface CloudIndicator {
  kind: CloudIndicatorKind;
  /** Короткая подпись рядом с иконкой. */
  label: string;
  /** Доступное имя кнопки: состояние и что оно значит. */
  accessibleLabel: string;
  /** Время последней синхронизации для подробной панели. */
  lastSyncText: string | null;
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function clock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function dayAndMonth(timestamp: number, includeYear: boolean): string {
  const date = new Date(timestamp);
  const day = date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
  return day;
}

/** «сегодня в 13:21», «вчера в 13:21», «12 декабря в 13:21». */
export function formatSyncMoment(timestamp: number, now = Date.now()): string {
  const day = startOfDay(timestamp);
  const today = startOfDay(now);
  const time = clock(timestamp);
  if (day === today) return `сегодня в ${time}`;
  if (day === today - 24 * 60 * 60 * 1000) return `вчера в ${time}`;
  const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear();
  return `${dayAndMonth(timestamp, !sameYear)} в ${time}`;
}

/** Для строки состояния: свежую синхронизацию называем «только что». */
export function formatSyncRelative(timestamp: number, now = Date.now()): string {
  if (now >= timestamp && now - timestamp < 60_000) return 'только что';
  return formatSyncMoment(timestamp, now);
}

/**
 * Сводит существующие состояния аккаунта, сети и useCloudSync в одно
 * состояние индикатора. Не создаёт отдельную модель синхронизации.
 */
export function resolveCloudIndicator(input: CloudIndicatorInput): CloudIndicator {
  const { signedIn, offline, status, pendingChanges, lastSyncedAt } = input;
  const now = input.now ?? Date.now();
  const lastSyncText = lastSyncedAt === null ? null : formatSyncMoment(lastSyncedAt, now);

  if (offline) {
    return {
      kind: 'offline',
      label: 'Офлайн-режим',
      accessibleLabel: 'Статус синхронизации: офлайн-режим. Изменения сохраняются локально',
      lastSyncText,
    };
  }

  if (!signedIn) {
    return {
      kind: 'guest',
      label: 'Только на этом устройстве',
      accessibleLabel:
        'Статус синхронизации: данные только на этом устройстве. Войдите, чтобы синхронизировать их между устройствами',
      lastSyncText,
    };
  }

  if (status === 'error') {
    return {
      kind: 'error',
      label: 'Не удалось синхронизировать изменения',
      accessibleLabel:
        'Статус синхронизации: не удалось синхронизировать изменения. Изменения сохранены локально',
      lastSyncText,
    };
  }

  if (status === 'conflict') {
    return {
      kind: 'conflict',
      label: 'Нужно выбрать версию',
      accessibleLabel:
        'Статус синхронизации: конфликт изменений. Нужно выбрать версию данных',
      lastSyncText,
    };
  }

  if (status === 'syncing') {
    return {
      kind: 'syncing',
      label: 'Синхронизация…',
      accessibleLabel: 'Статус синхронизации: идёт синхронизация',
      lastSyncText,
    };
  }

  if (pendingChanges || status === 'idle') {
    if (!pendingChanges && lastSyncedAt !== null) {
      const relative = formatSyncRelative(lastSyncedAt, now);
      return {
        kind: 'synced',
        label: `Синхронизировано · ${relative}`,
        accessibleLabel: `Статус синхронизации: синхронизировано. Последняя синхронизация ${relative}`,
        lastSyncText,
      };
    }
    return {
      kind: 'pending',
      label: 'Ожидает отправки',
      accessibleLabel:
        'Статус синхронизации: есть неотправленные изменения. Они сохранены локально',
      lastSyncText,
    };
  }

  const relative = lastSyncedAt === null ? null : formatSyncRelative(lastSyncedAt, now);
  return {
    kind: 'synced',
    label: relative ? `Синхронизировано · ${relative}` : 'Синхронизировано',
    accessibleLabel: relative
      ? `Статус синхронизации: синхронизировано. Последняя синхронизация ${relative}`
      : 'Статус синхронизации: синхронизировано. Все изменения сохранены',
    lastSyncText,
  };
}
