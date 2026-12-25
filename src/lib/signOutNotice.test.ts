import { describe, expect, it } from 'vitest';
import type { StorageLike } from './store';
import {
  readSignOutNotice,
  shouldShowSignOutNotice,
  SIGN_OUT_NOTICE_KEY,
  writeSignOutNotice,
} from './signOutNotice';

function memoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

describe('signOutNotice', () => {
  it('показывает уведомление только при выходе из аккаунта, где были курсы', () => {
    expect(shouldShowSignOutNotice('account-a', null, 2)).toBe(true);
    expect(shouldShowSignOutNotice('account-a', null, 0)).toBe(false);
    expect(shouldShowSignOutNotice(null, null, 2)).toBe(false);
    expect(shouldShowSignOutNotice('account-a', 'account-b', 2)).toBe(false);
  });

  it('сохраняет уведомление между перезагрузками и очищает его после входа', () => {
    const storage = memoryStorage();
    expect(readSignOutNotice(storage)).toBe(false);

    writeSignOutNotice(true, storage);
    expect(storage.getItem(SIGN_OUT_NOTICE_KEY)).toBe('1');
    expect(readSignOutNotice(storage)).toBe(true);

    writeSignOutNotice(false, storage);
    expect(readSignOutNotice(storage)).toBe(false);
  });

  it('не падает, если локальное хранилище недоступно', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error('нет доступа');
      },
      setItem: () => {
        throw new Error('нет доступа');
      },
      removeItem: () => {
        throw new Error('нет доступа');
      },
    };

    expect(readSignOutNotice(storage)).toBe(false);
    expect(() => writeSignOutNotice(true, storage)).not.toThrow();
  });
});
