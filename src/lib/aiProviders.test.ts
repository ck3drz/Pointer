import { describe, expect, it } from 'vitest';
import {
  AI_PROVIDERS,
  chatEndpoint,
  getAiProvider,
  isAiProviderId,
  normalizeChatEndpoint,
} from './aiProviders';

describe('AI_PROVIDERS', () => {
  it('у каждого провайдера есть уникальный id и название', () => {
    expect(new Set(AI_PROVIDERS.map((provider) => provider.id)).size).toBe(AI_PROVIDERS.length);
    for (const provider of AI_PROVIDERS) {
      expect(provider.label.trim()).not.toBe('');
    }
  });

  it('готовые провайдеры ходят по https и предлагают свою модель по умолчанию', () => {
    for (const provider of AI_PROVIDERS) {
      if (provider.id === 'custom') {
        expect(provider.endpoint).toBeNull();
        expect(provider.requiresKey).toBe(false);
        continue;
      }
      expect(provider.endpoint).toMatch(/^https:\/\//);
      expect(provider.models).toContain(provider.defaultModel);
      expect(provider.requiresKey).toBe(true);
    }
  });

  it('Anthropic получает браузерные заголовки, OpenAI — max_completion_tokens', () => {
    const anthropic = getAiProvider('anthropic');
    expect(anthropic.headers?.['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(anthropic.headers?.['anthropic-version']).toBeTruthy();

    expect(getAiProvider('openai').tokenParam).toBe('max_completion_tokens');
    expect(getAiProvider('openrouter').tokenParam).toBe('max_tokens');
  });

  it('распознаёт id провайдера и подставляет OpenRouter вместо неизвестного', () => {
    expect(isAiProviderId('gemini')).toBe(true);
    expect(isAiProviderId('unknown')).toBe(false);
    expect(isAiProviderId(null)).toBe(false);
    expect(getAiProvider('openai').label).toBe('OpenAI');
  });
});

describe('chatEndpoint', () => {
  it('берёт готовый адрес провайдера и не зависит от baseUrl', () => {
    expect(chatEndpoint('openrouter', 'http://localhost:1234/v1')).toBe(
      'https://openrouter.ai/api/v1/chat/completions',
    );
    expect(chatEndpoint('gemini')).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
  });

  it('собирает chat/completions для своего сервера', () => {
    expect(chatEndpoint('custom', 'http://localhost:11434')).toBe(
      'http://localhost:11434/v1/chat/completions',
    );
    expect(chatEndpoint('custom', 'http://localhost:11434/v1/')).toBe(
      'http://localhost:11434/v1/chat/completions',
    );
    expect(chatEndpoint('custom', 'https://proxy.example.com/openai/chat/completions/')).toBe(
      'https://proxy.example.com/openai/chat/completions',
    );
    expect(chatEndpoint('custom', 'https://proxy.example.com/openai/chat/completions?x=1')).toBe(
      'https://proxy.example.com/openai/chat/completions',
    );
  });

  it('отказывается от пустого и неразбираемого адреса', () => {
    expect(normalizeChatEndpoint('')).toBeNull();
    expect(normalizeChatEndpoint('   ')).toBeNull();
    expect(normalizeChatEndpoint('localhost:11434')).toBeNull();
    expect(normalizeChatEndpoint('ftp://localhost:11434')).toBeNull();
    expect(normalizeChatEndpoint('не url')).toBeNull();
  });

  it('разрешает HTTP только для локального сервера, а внешние адреса требует по HTTPS', () => {
    expect(normalizeChatEndpoint('http://127.0.0.1:11434/v1')).toBe(
      'http://127.0.0.1:11434/v1/chat/completions',
    );
    expect(normalizeChatEndpoint('http://[::1]:11434/v1')).toBe(
      'http://[::1]:11434/v1/chat/completions',
    );
    expect(normalizeChatEndpoint('http://192.168.1.10:11434/v1')).toBeNull();
    expect(normalizeChatEndpoint('http://proxy.example.com/v1')).toBeNull();
  });
});
