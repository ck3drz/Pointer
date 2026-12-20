import { beforeEach, describe, expect, it } from 'vitest';
import type { StorageLike } from './store';
import { getAiProvider } from './aiProviders';
import {
  AI_PREFERENCES_KEY,
  AI_SECRETS_KEY,
  clearAiSessionSecrets,
  clearLegacyAiSettings,
  deleteAiProviderProfile,
  dismissMigrationNotice,
  getActiveAiConfig,
  listAiProfiles,
  loadPreferencesState,
  markAiProfileChecked,
  maskApiKey,
  resolvedModel,
  saveAiProviderProfile,
  setActiveAiProvider,
} from './aiSettings';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

describe('aiSettings', () => {
  beforeEach(() => {
    clearAiSessionSecrets();
  });

  it('по умолчанию не имеет подключённого провайдера', () => {
    const storage = memoryStorage();

    expect(loadPreferencesState(storage)).toEqual({
      activeProvider: null,
      profiles: [],
      migrationNotice: false,
    });
    expect(listAiProfiles(storage)).toEqual([]);
    expect(getActiveAiConfig(storage)).toMatchObject({
      provider: null,
      connected: false,
      apiKey: '',
    });
  });

  it('хранит ключ только в памяти вкладки без запоминания и не пишет его в preferences', () => {
    const storage = memoryStorage();

    saveAiProviderProfile(
      {
        provider: 'openai',
        model: 'gpt-4.1-mini',
        apiKey: 'sk-secret',
        remember: false,
      },
      storage,
    );

    const prefs = JSON.parse(storage.values.get(AI_PREFERENCES_KEY) ?? '{}') as Record<string, unknown>;
    expect(JSON.stringify(prefs)).not.toContain('sk-secret');
    expect(storage.values.has(AI_SECRETS_KEY)).toBe(false);
    expect(getActiveAiConfig(storage)).toMatchObject({
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-secret',
      remember: false,
      connected: true,
    });

    clearAiSessionSecrets();
    expect(getActiveAiConfig(storage)).toMatchObject({
      provider: 'openai',
      apiKey: '',
      connected: false,
    });
  });

  it('сохраняет запомненный ключ в локальном secret storage и не синхронизирует его', () => {
    const storage = memoryStorage();

    saveAiProviderProfile(
      {
        provider: 'openrouter',
        model: 'google/gemma-4-31b-it:free',
        apiKey: 'sk-or-v1-1234567890a91f',
        remember: true,
      },
      storage,
    );

    const prefsText = storage.values.get(AI_PREFERENCES_KEY) ?? '';
    expect(prefsText).not.toContain('sk-or-v1-1234567890a91f');
    expect(storage.values.get(AI_SECRETS_KEY)).toContain('sk-or-v1-1234567890a91f');

    clearAiSessionSecrets();
    expect(getActiveAiConfig(storage)).toMatchObject({
      provider: 'openrouter',
      apiKey: 'sk-or-v1-1234567890a91f',
      remember: true,
      connected: true,
    });

    const otherDevice = memoryStorage();
    expect(getActiveAiConfig(otherDevice)).toMatchObject({
      provider: null,
      apiKey: '',
      connected: false,
    });
  });

  it('поддерживает несколько провайдеров, переключение и удаление активного', () => {
    const storage = memoryStorage();
    saveAiProviderProfile(
      { provider: 'openrouter', model: 'openrouter/model', apiKey: 'sk-or', remember: true },
      storage,
    );
    saveAiProviderProfile(
      { provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'sk-openai', remember: true },
      storage,
    );

    expect(getActiveAiConfig(storage).provider).toBe('openai');
    expect(listAiProfiles(storage)).toHaveLength(2);
    expect(listAiProfiles(storage).find((profile) => profile.provider === 'openai')?.isActive).toBe(
      true,
    );

    setActiveAiProvider('openrouter', storage);
    expect(getActiveAiConfig(storage).provider).toBe('openrouter');

    deleteAiProviderProfile('openai', storage);
    expect(listAiProfiles(storage).map((profile) => profile.provider)).toEqual(['openrouter']);
    expect(getActiveAiConfig(storage).provider).toBe('openrouter');

    deleteAiProviderProfile('openrouter', storage);
    expect(loadPreferencesState(storage).activeProvider).toBeNull();
    expect(getActiveAiConfig(storage).connected).toBe(false);
  });

  it('маскирует ключ и не показывает полный секрет в списке и после сохранения', () => {
    expect(maskApiKey('sk-or-v1-1234567890a91f')).toBe('sk-or-v1-••••••••a91f');
    expect(maskApiKey('short')).toBe('••••••••');
    expect(maskApiKey('')).toBe('');

    const storage = memoryStorage();
    saveAiProviderProfile(
      {
        provider: 'openrouter',
        model: 'openrouter/model',
        apiKey: 'sk-or-v1-1234567890a91f',
        remember: true,
      },
      storage,
    );
    const profiles = listAiProfiles(storage);
    expect(JSON.stringify(profiles)).not.toContain('1234567890');
    expect(profiles[0].keyMasked).toBe('sk-or-v1-••••••••a91f');
  });

  it('переносит старую настройку в профиль и не удаляет старое значение до подтверждения', () => {
    const storage = memoryStorage({
      'pointer/ai/v1': JSON.stringify({
        provider: 'openai',
        apiKey: 'sk-old-secret',
        model: 'gpt-4.1-mini',
        remember: true,
      }),
    });

    const state = loadPreferencesState(storage);
    expect(state).toMatchObject({
      activeProvider: 'openai',
      migrationNotice: true,
    });
    expect(state.profiles[0]).toMatchObject({ provider: 'openai', model: 'gpt-4.1-mini' });
    expect(storage.values.has('pointer/ai/v1')).toBe(true);
    expect(storage.values.get(AI_PREFERENCES_KEY)).not.toContain('sk-old-secret');
    expect(getActiveAiConfig(storage)).toMatchObject({
      provider: 'openai',
      apiKey: 'sk-old-secret',
      connected: true,
    });

    clearLegacyAiSettings(storage);
    expect(storage.values.has('pointer/ai/v1')).toBe(false);
  });

  it('переносит старую настройку OpenRouter без запоминания только в память вкладки', () => {
    const storage = memoryStorage({
      'coursewright/openrouter/v1': JSON.stringify({
        apiKey: 'sk-old-tab',
        model: 'google/gemma-2-9b-it:free',
        remember: false,
      }),
    });

    const state = loadPreferencesState(storage);
    expect(state.activeProvider).toBe('openrouter');
    expect(state.profiles[0].model).toBe('google/gemma-2-9b-it:free');
    expect(storage.values.has(AI_SECRETS_KEY)).toBe(false);
    expect(getActiveAiConfig(storage)).toMatchObject({
      apiKey: 'sk-old-tab',
      remember: false,
      connected: true,
    });
  });

  it('не портит старую настройку при невозможности миграции', () => {
    const storage = memoryStorage({ 'pointer/ai/v1': '{не json' });

    expect(loadPreferencesState(storage)).toEqual({
      activeProvider: null,
      profiles: [],
      migrationNotice: false,
    });
    expect(storage.values.get('pointer/ai/v1')).toBe('{не json');

    saveAiProviderProfile(
      { provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'sk-new', remember: true },
      storage,
    );
    expect(getActiveAiConfig(storage).connected).toBe(true);
    expect(storage.values.get('pointer/ai/v1')).toBe('{не json');
  });

  it('подставляет модель по умолчанию и требует ключ для обычного провайдера', () => {
    const storage = memoryStorage();
    expect(
      resolvedModel({ provider: 'openai', model: '  ' }),
    ).toBe(getAiProvider('openai').defaultModel);

    expect(() =>
      saveAiProviderProfile({ provider: 'openai', model: 'gpt-4.1-mini' }, storage),
    ).toThrow(/API-ключ/);

    saveAiProviderProfile(
      {
        provider: 'openai',
        model: 'google/gemini-2.0-flash-exp:free',
        apiKey: 'sk-secret',
        remember: false,
      },
      storage,
    );
    expect(loadPreferencesState(storage).profiles[0].model).toBe(
      'google/gemini-2.0-flash-exp:free',
    );
  });

  it('поддерживает свой сервер без ключа и сохраняет Base URL', () => {
    const storage = memoryStorage();

    expect(() =>
      saveAiProviderProfile({ provider: 'custom', model: 'qwen3:8b', baseUrl: 'not-a-url' }, storage),
    ).toThrow(/Base URL/);

    saveAiProviderProfile(
      {
        provider: 'custom',
        model: 'qwen3:8b',
        baseUrl: 'https://llm.example.com/v1',
        remember: false,
      },
      storage,
    );

    expect(getActiveAiConfig(storage)).toMatchObject({
      provider: 'custom',
      baseUrl: 'https://llm.example.com/v1',
      model: 'qwen3:8b',
      apiKey: '',
      connected: true,
    });
  });

  it('сохраняет последний ключ при редактировании без нового ключа и обновляет время проверки', () => {
    const storage = memoryStorage();
    saveAiProviderProfile(
      {
        provider: 'openai',
        model: 'gpt-4.1-mini',
        apiKey: 'sk-existing',
        remember: true,
      },
      storage,
    );
    clearAiSessionSecrets();

    saveAiProviderProfile(
      {
        provider: 'openai',
        model: 'gpt-4.1',
        apiKey: '',
        remember: true,
      },
      storage,
    );
    expect(getActiveAiConfig(storage).apiKey).toBe('sk-existing');

    markAiProfileChecked('openai', '2026-12-20T10:00:00.000Z', storage);
    expect(listAiProfiles(storage)[0].lastCheckedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(storage.values.has('pointer/ai/v1')).toBe(false);
  });

  it('скрывает уведомление о миграции после подтверждения', () => {
    const storage = memoryStorage({
      'pointer/ai/v1': JSON.stringify({ provider: 'openai', apiKey: 'sk-old', remember: true }),
    });
    expect(loadPreferencesState(storage).migrationNotice).toBe(true);

    dismissMigrationNotice(storage);
    expect(loadPreferencesState(storage).migrationNotice).toBe(false);
  });

  it('не попадает в резервную копию библиотеки и не содержит apiKey в публичном состоянии', () => {
    const storage = memoryStorage();
    saveAiProviderProfile(
      { provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'sk-secret', remember: true },
      storage,
    );
    expect(JSON.stringify(loadPreferencesState(storage))).not.toContain('sk-secret');
    expect(JSON.stringify(listAiProfiles(storage))).not.toContain('sk-secret');
  });
});
