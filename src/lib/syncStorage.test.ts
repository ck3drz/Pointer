import { describe, expect, it } from 'vitest';
import type { StorageLike } from './store';
import { createCourse, loadState, saveState, STORAGE_KEY } from './store';
import {
  accountStateKey,
  annotationsBaselineSynced,
  loadAccountState,
  loadLastSyncedAt,
  markAnnotationsBaselineSynced,
  saveLastSyncedAt,
} from './syncStorage';
import { demoBlueprint } from '../data/demo';

function memoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

describe('syncStorage', () => {
  it('copies the guest library into the first account without removing the guest copy', () => {
    const storage = memoryStorage();
    const course = createCourse(demoBlueprint, 'import');
    const guest = { courses: [course], progress: {}, schedule: {} };
    saveState(guest, storage);

    const account = loadAccountState('account-a', storage);
    account.courses[0].title = 'Изменено в аккаунте';
    saveState(account, storage, accountStateKey('account-a'));

    expect(loadState(storage).courses[0].title).toBe(course.title);
    expect(loadAccountState('account-a', storage).courses[0].title).toBe('Изменено в аккаунте');
  });

  it('does not seed a different account with the first account library', () => {
    const storage = memoryStorage();
    const course = createCourse(demoBlueprint, 'import');
    saveState({ courses: [course], progress: {}, schedule: {} }, storage);
    loadAccountState('account-a', storage);

    expect(loadAccountState('account-b', storage)).toEqual({
      courses: [],
      progress: {},
      schedule: {},
    });
  });

  it('does not overwrite damaged guest data while binding the first account', () => {
    const storage = memoryStorage();
    const damaged = '{not json';
    storage.setItem(STORAGE_KEY, damaged);

    expect(() => loadAccountState('account-a', storage)).toThrow('Локальные данные повреждены');
    expect(storage.getItem(STORAGE_KEY)).toBe(damaged);
    expect(storage.getItem(accountStateKey('account-a'))).toBeNull();
  });

  it('хранит время последней синхронизации отдельно для каждого аккаунта', () => {
    const storage = memoryStorage();
    expect(loadLastSyncedAt('account-a', storage)).toBeNull();

    saveLastSyncedAt('account-a', 1_700_000_000_000, storage);
    saveLastSyncedAt('account-b', 1_700_000_100_000, storage);

    expect(loadLastSyncedAt('account-a', storage)).toBe(1_700_000_000_000);
    expect(loadLastSyncedAt('account-b', storage)).toBe(1_700_000_100_000);
    expect(loadLastSyncedAt('account-c', storage)).toBeNull();
  });

  it('хранит маркер миграции аннотаций отдельно для каждого аккаунта', () => {
    const storage = memoryStorage();
    expect(annotationsBaselineSynced('account-a', storage)).toBe(false);

    markAnnotationsBaselineSynced('account-a', storage);

    expect(annotationsBaselineSynced('account-a', storage)).toBe(true);
    expect(annotationsBaselineSynced('account-b', storage)).toBe(false);
  });

  it('не падает из-за испорченного времени синхронизации', () => {
    const storage = memoryStorage();
    storage.setItem('pointer/sync/last/account-a', 'не число');
    expect(loadLastSyncedAt('account-a', storage)).toBeNull();
  });
});
