import { AI_SECRETS_KEY, clearAiSessionSecrets } from './aiSettings';
import { CHAT_STORAGE_PREFIX } from './assistantChat';
import { PENDING_AI_SELECTION_KEY } from './assistant';

/** Очищает локальные секреты и историю AI-чатов при выходе, не затрагивая библиотеку. */
export function clearSensitiveLocalData(): void {
  clearAiSessionSecrets();
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.removeItem(AI_SECRETS_KEY);
  } catch {
    // Приватный режим может запретить localStorage — библиотека уже работает без этой очистки.
  }

  try {
    const storage = window.localStorage;
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key?.startsWith(CHAT_STORAGE_PREFIX)) storage.removeItem(key);
    }
  } catch {
    // Очистка истории не должна мешать выходу из аккаунта.
  }

  try {
    window.sessionStorage.removeItem(PENDING_AI_SELECTION_KEY);
  } catch {
    // sessionStorage может быть недоступен в приватном режиме.
  }
}
