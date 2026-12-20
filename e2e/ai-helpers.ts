import type { Page } from '@playwright/test';

export const AI_PREFERENCES_KEY = 'pointer/ai/v2/preferences';
export const AI_SECRETS_KEY = 'pointer/ai/v2/secrets';

export interface SeedAiProfileOptions {
  provider?: string;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  remember?: boolean;
  activeProvider?: string;
  migrationNotice?: boolean;
}

const DEFAULT_MODELS: Record<string, string> = {
  openrouter: 'google/gemma-4-31b-it:free',
  openai: 'gpt-4.1-mini',
  gemini: 'gemini-2.5-flash',
  anthropic: 'claude-sonnet-4-5',
  deepseek: 'deepseek-chat',
  mistral: 'mistral-small-latest',
  groq: 'llama-3.3-70b-versatile',
  custom: 'qwen3:8b',
};

export async function seedAiProfile(
  page: Page,
  options: SeedAiProfileOptions = {},
): Promise<void> {
  const provider = options.provider ?? 'openrouter';
  const model = options.model ?? DEFAULT_MODELS[provider] ?? 'google/gemma-4-31b-it:free';
  const apiKey = options.apiKey ?? 'sk-or-test';
  const remember = options.remember ?? true;
  const activeProvider = options.activeProvider ?? provider;
  const baseUrl = options.baseUrl;
  const migrationNotice = options.migrationNotice ?? false;

  await page.addInitScript(
    ({ prefsKey, secretsKey, profile, secret, rememberSecret, active, notice }) => {
      localStorage.setItem(
        prefsKey,
        JSON.stringify({
          version: 2,
          activeProvider: active,
          profiles: [profile],
          migrationNotice: notice,
        }),
      );
      if (rememberSecret && secret) {
        localStorage.setItem(
          secretsKey,
          JSON.stringify({ version: 2, secrets: [{ provider: profile.provider, apiKey: secret }] }),
        );
      } else {
        localStorage.removeItem(secretsKey);
      }
    },
    {
      prefsKey: AI_PREFERENCES_KEY,
      secretsKey: AI_SECRETS_KEY,
      profile: {
        provider,
        model,
        ...(baseUrl ? { baseUrl } : {}),
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
      secret: apiKey,
      rememberSecret: remember,
      active: activeProvider,
      notice: migrationNotice,
    },
  );
}
