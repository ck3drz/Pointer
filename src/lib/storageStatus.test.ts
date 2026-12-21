import { describe, expect, it } from 'vitest';
import type { StorageLike } from './store';
import {
  LAST_LOCAL_SAVE_KEY,
  readLastLocalSave,
  resolveStorageStatus,
  writeLastLocalSave,
} from './storageStatus';

const now = new Date(2026, 11, 21, 12, 0, 0).getTime();

function memoryStorage(): StorageLike & { value: string | null } {
  const store = {
    value: null as string | null,
    getItem: () => store.value,
    setItem: (_key: string, next: string) => {
      store.value = next;
    },
    removeItem: () => {
      store.value = null;
    },
  };
  return store;
}

const base = {
  signedIn: true,
  offline: false,
  cloudStatus: 'idle' as const,
  pendingChanges: false,
  lastLocalSavedAt: now - 20_000,
  lastSyncedAt: null,
  now,
};

describe('storageStatus', () => {
  it('сохраняет и читает время последнего локального сохранения', () => {
    const storage = memoryStorage();
    expect(readLastLocalSave(storage)).toBeNull();
    writeLastLocalSave(now, storage);
    expect(storage.value).not.toBeNull();
    expect(readLastLocalSave(storage)).toBe(now);
    expect(LAST_LOCAL_SAVE_KEY).toBe('pointer/storage/last-saved/v1');
  });

  it('в гостевом режиме честно показывает хранение только на устройстве', () => {
    const view = resolveStorageStatus({ ...base, signedIn: false });
    expect(view.status).toBe('local-only');
    expect(view.label).toBe('Только на этом устройстве');
    expect(view.where).toContain('в этом браузере');
    expect(view.lastSavedText).toBe('только что');
    expect(view.requiresSignIn).toBe(true);
    expect(view.action).toContain('Войдите');
  });

  it('не называет данные синхронизированными, пока Supabase не подтвердил запись', () => {
    const pending = resolveStorageStatus({ ...base, pendingChanges: true, cloudStatus: 'idle' });
    expect(pending.status).toBe('local-saved');
    expect(pending.where).toContain('не подтверждены в аккаунте');
    expect(pending.queueText).toContain('неотправленные');

    const idleWithOldSync = resolveStorageStatus({
      ...base,
      cloudStatus: 'idle',
      lastSyncedAt: now - 60_000,
    });
    expect(idleWithOldSync.status).toBe('local-saved');

    const synced = resolveStorageStatus({
      ...base,
      cloudStatus: 'synced',
      lastSyncedAt: now - 10_000,
    });
    expect(synced.status).toBe('synced');
    expect(synced.where).toContain('в аккаунте');
    expect(synced.queueText).toBe('Очереди офлайн-изменений нет.');
  });

  it('различает офлайн-очередь, синхронизацию, конфликт и ошибку', () => {
    const offlinePending = resolveStorageStatus({
      ...base,
      offline: true,
      pendingChanges: true,
      cloudStatus: 'error',
    });
    expect(offlinePending.status).toBe('offline-pending');
    expect(offlinePending.action).toContain('Подключитесь к сети');
    expect(offlinePending.lastSavedText).toBe('только что');

    const offlineSaved = resolveStorageStatus({
      ...base,
      offline: true,
      pendingChanges: false,
      cloudStatus: 'synced',
      lastSyncedAt: now - 60_000,
    });
    expect(offlineSaved.status).toBe('local-saved');
    expect(offlineSaved.label).toContain('офлайн');

    expect(resolveStorageStatus({ ...base, cloudStatus: 'syncing' }).status).toBe('syncing');
    expect(resolveStorageStatus({ ...base, cloudStatus: 'conflict' }).status).toBe('conflict');
    const error = resolveStorageStatus({ ...base, cloudStatus: 'error' });
    expect(error.status).toBe('error');
    expect(error.canRetry).toBe(true);
    expect(error.action).toContain('Повторите');
  });

  it('ошибка локального сохранения важнее состояния сети', () => {
    const view = resolveStorageStatus({
      ...base,
      signedIn: false,
      offline: true,
      localSaveError: 'Нет места',
    });
    expect(view.status).toBe('error');
    expect(view.label).toBe('Ошибка локального сохранения');
    expect(view.where).toContain('не удалось записать');
  });
});
