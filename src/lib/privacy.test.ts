// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { AI_PREFERENCES_KEY, AI_SECRETS_KEY, clearAiSessionSecrets, getAiProviderSecret, saveAiProviderProfile } from './aiSettings';
import { CHAT_STORAGE_PREFIX } from './assistantChat';
import { PENDING_AI_SELECTION_KEY } from './assistant';
import { clearSensitiveLocalData } from './privacy';

describe('clearSensitiveLocalData', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearAiSessionSecrets();
  });

  it('удаляет запомненный AI-ключ, историю чатов и перенесённое выделение', () => {
    saveAiProviderProfile({
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-secret',
      remember: true,
    });
    window.localStorage.setItem(`${CHAT_STORAGE_PREFIX}/account/user-1`, '{"entries":[]}');
    window.localStorage.setItem(`${CHAT_STORAGE_PREFIX}/guest`, '{"entries":[]}');
    window.localStorage.setItem('pointer/state/v1', '{"courses":[]}');
    window.sessionStorage.setItem(PENDING_AI_SELECTION_KEY, '{"selectedText":"секрет"}');

    clearSensitiveLocalData();

    expect(window.localStorage.getItem(AI_SECRETS_KEY)).toBeNull();
    expect(window.localStorage.getItem(`${CHAT_STORAGE_PREFIX}/account/user-1`)).toBeNull();
    expect(window.localStorage.getItem(`${CHAT_STORAGE_PREFIX}/guest`)).toBeNull();
    expect(window.sessionStorage.getItem(PENDING_AI_SELECTION_KEY)).toBeNull();
    expect(window.localStorage.getItem('pointer/state/v1')).not.toBeNull();
    expect(window.localStorage.getItem(AI_PREFERENCES_KEY)).not.toBeNull();
    expect(getAiProviderSecret('openai')).toBe('');
  });
});
