import type { StorageLike } from './store';

export const SIGN_OUT_NOTICE_KEY = 'pointer/notice/signed-out/v1';

export function shouldShowSignOutNotice(
  previousUserId: string | null,
  currentUserId: string | null,
  previousCourseCount: number,
): boolean {
  return Boolean(previousUserId && !currentUserId && previousCourseCount > 0);
}

export function readSignOutNotice(storage?: StorageLike): boolean {
  try {
    const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
    return target?.getItem(SIGN_OUT_NOTICE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSignOutNotice(visible: boolean, storage?: StorageLike): void {
  try {
    const target = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
    if (!target) return;
    if (visible) target.setItem(SIGN_OUT_NOTICE_KEY, '1');
    else target.removeItem(SIGN_OUT_NOTICE_KEY);
  } catch {
    // Уведомление не должно мешать выходу из аккаунта, если хранилище недоступно.
  }
}
