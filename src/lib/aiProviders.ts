export type AiProviderId =
  | 'openrouter'
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'deepseek'
  | 'mistral'
  | 'groq'
  | 'custom';

/**
 * Описание OpenAI-совместимого провайдера. Все preset-адреса — полные URL
 * метода chat/completions; для своего сервера адрес собирается из базы.
 */
export interface AiProvider {
  id: AiProviderId;
  label: string;
  /** Полный адрес chat/completions; null — адрес вводит пользователь. */
  endpoint: string | null;
  keysUrl: string | null;
  keyPlaceholder: string;
  models: string[];
  defaultModel: string;
  requiresKey: boolean;
  /** Как называется лимит ответа в теле запроса. */
  tokenParam: 'max_tokens' | 'max_completion_tokens';
  /** Дополнительные заголовки, без которых браузерный запрос не пройдёт. */
  headers?: Record<string, string>;
  note?: string;
}

export const DEFAULT_PROVIDER_ID: AiProviderId = 'openrouter';

export const DEFAULT_CUSTOM_BASE_URL = 'http://localhost:11434/v1';

export const AI_PROVIDERS: AiProvider[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    keysUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-or-v1-...',
    models: [
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
      'meta/muse-ember-1.1:free',
    ],
    defaultModel: 'google/gemma-4-31b-it:free',
    requiresKey: true,
    tokenParam: 'max_tokens',
    note: 'У бесплатных моделей есть лимиты, а их ID меняются — проверяйте каталог OpenRouter.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    keysUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'sk-...',
    models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'],
    defaultModel: 'gpt-4.1-mini',
    requiresKey: true,
    tokenParam: 'max_completion_tokens',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    keysUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'AIza...',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    defaultModel: 'gemini-2.5-flash',
    requiresKey: true,
    tokenParam: 'max_tokens',
    note: 'Запрос идёт на OpenAI-совместимый адрес Gemini, поэтому подходит обычный ключ из AI Studio.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    endpoint: 'https://api.anthropic.com/v1/chat/completions',
    keysUrl: 'https://console.anthropic.com/settings/keys',
    keyPlaceholder: 'sk-ant-...',
    models: ['claude-sonnet-4-5', 'claude-haiku-4-5'],
    defaultModel: 'claude-sonnet-4-5',
    requiresKey: true,
    tokenParam: 'max_tokens',
    headers: {
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    note: 'Браузерные запросы Anthropic разрешает только с отдельным заголовком — клиент добавляет его сам.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    keysUrl: 'https://platform.deepseek.com/api_keys',
    keyPlaceholder: 'sk-...',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    defaultModel: 'deepseek-chat',
    requiresKey: true,
    tokenParam: 'max_tokens',
  },
  {
    id: 'mistral',
    label: 'Mistral',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    keysUrl: 'https://console.mistral.ai/api-keys',
    keyPlaceholder: 'ключ Mistral',
    models: ['mistral-small-latest', 'mistral-large-latest'],
    defaultModel: 'mistral-small-latest',
    requiresKey: true,
    tokenParam: 'max_tokens',
  },
  {
    id: 'groq',
    label: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    keysUrl: 'https://console.groq.com/keys',
    keyPlaceholder: 'gsk_...',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    defaultModel: 'llama-3.3-70b-versatile',
    requiresKey: true,
    tokenParam: 'max_tokens',
  },
  {
    id: 'custom',
    label: 'Свой сервер',
    endpoint: null,
    keysUrl: null,
    keyPlaceholder: 'необязательно',
    models: [],
    defaultModel: '',
    requiresKey: false,
    tokenParam: 'max_tokens',
    note: 'Ollama, LM Studio, vLLM или прокси с OpenAI-совместимым API. Укажите адрес до /v1; ключ можно оставить пустым.',
  },
];

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === 'string' && AI_PROVIDERS.some((provider) => provider.id === value);
}

export function getAiProvider(id: AiProviderId): AiProvider {
  return AI_PROVIDERS.find((provider) => provider.id === id) ?? AI_PROVIDERS[0];
}

/**
 * Приводит введённый адрес к полному chat/completions. База без пути получает
 * /v1 — так работает Ollama и LM Studio, если вставить только хост с портом.
 */
export function normalizeChatEndpoint(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol === 'http:' && !loopback) return null;

  let path = url.pathname.replace(/\/+$/, '');
  if (!path) path = '/v1';
  if (!path.endsWith('/chat/completions')) path = `${path}/chat/completions`;

  return `${url.origin}${path}`;
}

export function chatEndpoint(providerId: AiProviderId, baseUrl = ''): string | null {
  const provider = getAiProvider(providerId);
  if (provider.endpoint) return provider.endpoint;
  return normalizeChatEndpoint(baseUrl);
}
