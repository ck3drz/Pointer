// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { syncAiSettings } from './aiSync';
import { clearAiSessionSecrets, getAiProviderSecret, saveAiProviderProfile } from './aiSettings';
import { loadSupabase } from './supabase';

vi.mock('./supabase', () => ({
  loadSupabase: vi.fn(),
}));

const mockedLoadSupabase = vi.mocked(loadSupabase);

describe('syncAiSettings через RPC Supabase', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearAiSessionSecrets();
    mockedLoadSupabase.mockReset();
  });

  it('читает и сохраняет ключи только через load_ai_settings/save_ai_settings', async () => {
    saveAiProviderProfile({
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-local-secret',
      remember: true,
    });
    const rpc = vi.fn((name: string) => {
      if (name === 'load_ai_settings') return Promise.resolve({ data: null, error: null });
      return Promise.resolve({ data: null, error: null });
    });
    mockedLoadSupabase.mockResolvedValue({ rpc } as never);

    await syncAiSettings('user-1');

    expect(rpc).toHaveBeenCalledWith('load_ai_settings');
    expect(rpc).toHaveBeenCalledWith('save_ai_settings', {
      p_settings: expect.objectContaining({
        secrets: [expect.objectContaining({ provider: 'openai', apiKey: 'sk-local-secret' })],
      }),
      p_expected_version: null,
    });
    expect(rpc).not.toHaveBeenCalledWith('ai_settings');
  });

  it('применяет расшифрованный ключ из load_ai_settings локально', async () => {
    const rpc = vi.fn((name: string) => {
      if (name === 'load_ai_settings') {
        return Promise.resolve({
          data: {
            profiles: [
              {
                provider: 'openai',
                model: 'gpt-4.1-mini',
                updatedAt: '2026-01-01T10:00:00.000Z',
              },
            ],
            activeProvider: 'openai',
            secrets: [
              {
                provider: 'openai',
                apiKey: 'sk-from-cloud',
                updatedAt: '2026-01-01T10:00:00.000Z',
              },
            ],
            version: 'v1',
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });
    mockedLoadSupabase.mockResolvedValue({ rpc } as never);

    await syncAiSettings('user-1');

    expect(getAiProviderSecret('openai')).toBe('sk-from-cloud');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('повторяет синхронизацию при конфликте версии и объединяет изменения', async () => {
    saveAiProviderProfile({
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-local-secret',
      remember: true,
    });
    let loadCount = 0;
    const rpc = vi.fn((name: string, _payload?: Record<string, unknown>) => {
      if (name === 'load_ai_settings') {
        loadCount += 1;
        if (loadCount === 1) {
          return Promise.resolve({
            data: { profiles: [], activeProvider: null, secrets: [], version: 'v1' },
            error: null,
          });
        }
        return Promise.resolve({
          data: {
            profiles: [
              {
                provider: 'deepseek',
                model: 'deepseek-chat',
                updatedAt: '2026-01-01T10:00:00.000Z',
              },
            ],
            activeProvider: 'deepseek',
            secrets: [],
            version: 'v2',
          },
          error: null,
        });
      }
      if (name === 'save_ai_settings') {
        return loadCount === 1
          ? Promise.resolve({
              data: null,
              error: { code: '40001', message: 'AI_SETTINGS_CONFLICT' },
            })
          : Promise.resolve({ data: { version: 'v3' }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });
    mockedLoadSupabase.mockResolvedValue({ rpc } as never);

    await syncAiSettings('user-1');

    const saveCalls = rpc.mock.calls.filter(([name]) => name === 'save_ai_settings');
    expect(saveCalls).toHaveLength(2);
    expect(saveCalls[0][1]).toEqual(expect.objectContaining({ p_expected_version: 'v1' }));
    expect(saveCalls[1][1]).toEqual(
      expect.objectContaining({
        p_expected_version: 'v2',
        p_settings: expect.objectContaining({
          profiles: expect.arrayContaining([
            expect.objectContaining({ provider: 'deepseek' }),
            expect.objectContaining({ provider: 'openai' }),
          ]),
          secrets: [expect.objectContaining({ provider: 'openai', apiKey: 'sk-local-secret' })],
        }),
      }),
    );
  });

  it('объясняет, что нужно заново применить схему при отсутствии RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.load_ai_settings' },
    });
    mockedLoadSupabase.mockResolvedValue({ rpc } as never);

    await expect(syncAiSettings('user-1')).rejects.toThrow(/supabase\/schema\.sql/);
  });
});
