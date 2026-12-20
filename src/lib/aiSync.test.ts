import { describe, expect, it } from 'vitest';
import { mergeAiSnapshots } from './aiSync';
import type { AiSettingsSyncSnapshot } from './aiSettings';

function snapshot(overrides: Partial<AiSettingsSyncSnapshot> = {}): AiSettingsSyncSnapshot {
  return {
    profiles: [],
    activeProvider: null,
    secrets: [],
    ...overrides,
  };
}

describe('mergeAiSnapshots', () => {
  it('выбирает более новый профиль для каждого провайдера', () => {
    const local = snapshot({
      profiles: [
        {
          provider: 'openai',
          model: 'gpt-local',
          updatedAt: '2026-01-01T10:00:00.000Z',
        },
      ],
    });
    const remote = snapshot({
      profiles: [
        {
          provider: 'openai',
          model: 'gpt-remote',
          updatedAt: '2026-01-01T11:00:00.000Z',
        },
        {
          provider: 'openrouter',
          model: 'remote-model',
          updatedAt: '2026-01-01T09:00:00.000Z',
        },
      ],
    });
    const merged = mergeAiSnapshots(local, remote);
    expect(merged.profiles.map((profile) => [profile.provider, profile.model])).toEqual([
      ['openai', 'gpt-remote'],
      ['openrouter', 'remote-model'],
    ]);
  });

  it('синхронизирует ключ, удаление и переключает активный провайдер', () => {
    const local = snapshot({
      activeProvider: 'openai',
      profiles: [
        {
          provider: 'openai',
          model: 'gpt-local',
          updatedAt: '2026-01-01T10:00:00.000Z',
        },
      ],
      secrets: [
        { provider: 'openai', apiKey: 'sk-local', updatedAt: '2026-01-01T10:00:00.000Z' },
        { provider: 'deepseek', apiKey: null, updatedAt: '2026-01-01T10:00:00.000Z' },
      ],
    });
    const remote = snapshot({
      activeProvider: 'openai',
      profiles: local.profiles,
      secrets: [
        { provider: 'openai', apiKey: 'sk-remote', updatedAt: '2026-01-01T11:00:00.000Z' },
        { provider: 'deepseek', apiKey: 'sk-old', updatedAt: '2026-01-01T09:00:00.000Z' },
      ],
    });
    const merged = mergeAiSnapshots(local, remote);
    expect(merged.secrets).toEqual([
      { provider: 'deepseek', apiKey: null, updatedAt: '2026-01-01T10:00:00.000Z' },
      { provider: 'openai', apiKey: 'sk-remote', updatedAt: '2026-01-01T11:00:00.000Z' },
    ]);
    expect(merged.activeProvider).toBe('openai');
  });

  it('не выбирает активным провайдера, которого нет в объединённых профилях', () => {
    const merged = mergeAiSnapshots(
      snapshot({ activeProvider: 'openai' }),
      snapshot({ activeProvider: 'deepseek' }),
    );
    expect(merged.activeProvider).toBeNull();
  });
});
