import { describe, expect, it, vi } from 'vitest';
import { chatCompletion, checkConnection, type AiConnection } from './aiApi';

const OPENROUTER: AiConnection = { provider: 'openrouter', apiKey: 'secret-key' };

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function answer(content = 'готовый ответ'): Response {
  return jsonResponse({
    model: 'test/model',
    choices: [{ message: { content } }],
  });
}

function requestOptions(extra: { model?: string } = {}) {
  return {
    model: extra.model ?? 'test/model',
    messages: [{ role: 'user' as const, content: 'привет' }],
  };
}

describe('chatCompletion', () => {
  it('отправляет ключ в OpenRouter и возвращает текст ответа', async () => {
    const fetchImpl = vi.fn(async () => answer());

    const result = await chatCompletion(
      OPENROUTER,
      requestOptions(),
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.content).toBe('готовый ответ');
    expect(result.model).toBe('test/model');

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-key');
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'test/model',
      messages: [{ role: 'user', content: 'привет' }],
      max_tokens: 4096,
      usage: { include: true },
    });
  });

  it('возвращает статистику токенов, если её прислал провайдер', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        model: 'test/model',
        usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
        choices: [{ message: { content: 'готовый ответ' } }],
      }),
    );

    const result = await chatCompletion(
      OPENROUTER,
      requestOptions(),
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.usage).toEqual({
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
    });
  });

  it('читает стоимость запроса, если провайдер её вернул', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        model: 'test/model',
        usage: {
          prompt_tokens: 120,
          completion_tokens: 30,
          total_tokens: 150,
          cost: 0.0012,
        },
        choices: [{ message: { content: 'готовый ответ' } }],
      }),
    );

    const result = await chatCompletion(
      OPENROUTER,
      requestOptions(),
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.usage).toEqual({
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
      cost: 0.0012,
    });
  });

  it('использует адрес и лимит токенов OpenAI', async () => {
    const fetchImpl = vi.fn(async () => answer());

    await chatCompletion(
      { provider: 'openai', apiKey: 'sk-test' },
      requestOptions({ model: 'gpt-4.1-mini' }),
      fetchImpl as unknown as typeof fetch,
    );

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.max_completion_tokens).toBe(4096);
    expect(body.max_tokens).toBeUndefined();
    expect(body.usage).toBeUndefined();
  });

  it('идёт на OpenAI-совместимый адрес Gemini', async () => {
    const fetchImpl = vi.fn(async () => answer());

    await chatCompletion(
      { provider: 'gemini', apiKey: 'AIza-test' },
      requestOptions({ model: 'gemini-2.5-flash' }),
      fetchImpl as unknown as typeof fetch,
    );

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer AIza-test');
  });

  it('добавляет заголовки, без которых Anthropic не пускает браузер', async () => {
    const fetchImpl = vi.fn(async () => answer());

    await chatCompletion(
      { provider: 'anthropic', apiKey: 'sk-ant-test' },
      requestOptions({ model: 'claude-sonnet-4-5' }),
      fetchImpl as unknown as typeof fetch,
    );

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(url).toBe('https://api.anthropic.com/v1/chat/completions');
    expect(headers['x-api-key']).toBe('sk-ant-test');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
  });

  it('собирает адрес своего сервера и не шлёт пустой ключ', async () => {
    const fetchImpl = vi.fn(async () => answer());

    await chatCompletion(
      { provider: 'custom', baseUrl: 'http://localhost:11434', apiKey: '' },
      requestOptions({ model: 'llama3.1:8b' }),
      fetchImpl as unknown as typeof fetch,
    );

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('объясняет пустой адрес своего сервера', async () => {
    const fetchImpl = vi.fn(async () => answer());

    await expect(
      chatCompletion(
        { provider: 'custom', baseUrl: 'не url', apiKey: '' },
        requestOptions(),
        fetchImpl as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 0,
      message: expect.stringContaining('Укажите адрес сервера'),
    });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('переходит на max_completion_tokens, если модель не принимает max_tokens', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (bodies.length === 1) {
        return jsonResponse(
          {
            error: {
              message:
                "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
            },
          },
          400,
        );
      }
      return answer();
    });

    await chatCompletion(
      { provider: 'custom', baseUrl: 'https://api.example-proxy.test/v1', apiKey: 'key' },
      { ...requestOptions(), temperature: 0.4 },
      fetchImpl as unknown as typeof fetch,
    );

    expect(bodies).toHaveLength(2);
    expect(bodies[1].max_tokens).toBeUndefined();
    expect(bodies[1].max_completion_tokens).toBe(4096);
  });

  it('убирает temperature, если модель её не поддерживает', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (bodies.length === 1) {
        return jsonResponse(
          {
            error: {
              message:
                "Unsupported value: 'temperature' does not support 0.4 with this model. Only the default (1) value is supported.",
            },
          },
          400,
        );
      }
      return answer();
    });

    await chatCompletion(
      { provider: 'openai', apiKey: 'sk-test' },
      { ...requestOptions({ model: 'o3-mini' }), temperature: 0.4 },
      fetchImpl as unknown as typeof fetch,
    );

    expect(bodies).toHaveLength(2);
    expect(bodies[1].temperature).toBeUndefined();
    expect(bodies[1].max_completion_tokens).toBe(4096);
  });

  it('превращает HTTP-ошибку в AiApiError с Retry-After и именем провайдера', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            message: 'Provider returned error',
            code: 429,
            metadata: { provider_name: 'Google' },
          },
        },
        429,
        { 'Retry-After': '7' },
      ),
    );

    await expect(
      chatCompletion(OPENROUTER, requestOptions(), fetchImpl as unknown as typeof fetch),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 429,
      retryAfter: 7,
      provider: 'Google',
      providerLabel: 'OpenRouter',
      code: '429',
      message: 'Provider returned error',
    });
  });

  it('считает пустой ответ ошибкой, сохраняя потраченные токены', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        usage: { prompt_tokens: 40, completion_tokens: 0, total_tokens: 40, cost: 0.0001 },
        choices: [{ message: { content: '' } }],
      }),
    );

    await expect(
      chatCompletion(OPENROUTER, requestOptions(), fetchImpl as unknown as typeof fetch),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 200,
      retryable: true,
      message: expect.stringContaining('пустой ответ'),
      usage: {
        promptTokens: 40,
        completionTokens: 0,
        totalTokens: 40,
        cost: 0.0001,
      },
    });
  });

  it('сохраняет usage в ошибке внутри ответа провайдера', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        usage: { prompt_tokens: 30, completion_tokens: 10, total_tokens: 40 },
        error: { message: 'Provider returned error', code: 502, metadata: { provider_name: 'Test' } },
      }),
    );

    await expect(
      chatCompletion(OPENROUTER, requestOptions(), fetchImpl as unknown as typeof fetch),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 200,
      provider: 'Test',
      usage: { promptTokens: 30, completionTokens: 10, totalTokens: 40 },
    });
  });

  it('понимает ошибки в формате { message } без поля error', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ message: 'Prompt is too long' }, 422));

    await expect(
      chatCompletion(OPENROUTER, requestOptions(), fetchImpl as unknown as typeof fetch),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 422,
      message: 'Prompt is too long',
    });
  });

  it('понимает content частями и объясняет обрезанный ответ', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        choices: [
          {
            finish_reason: 'length',
            message: { content: [{ type: 'text', text: '' }] },
          },
        ],
      }),
    );

    await expect(
      chatCompletion(OPENROUTER, requestOptions(), fetchImpl as unknown as typeof fetch),
    ).rejects.toMatchObject({
      status: 200,
      message: expect.stringContaining('лимиту токенов'),
    });
  });

  it('понимает обрезанный ответ Anthropic по max_tokens', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        choices: [{ finish_reason: 'max_tokens', message: { content: '' } }],
      }),
    );

    await expect(
      chatCompletion(
        { provider: 'anthropic', apiKey: 'sk-ant-test' },
        requestOptions(),
        fetchImpl as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({
      status: 200,
      message: expect.stringContaining('лимиту токенов'),
    });
  });

  it('видит ошибку провайдера внутри ответа со статусом 200', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        model: 'test/model',
        error: {
          message: 'Provider returned error',
          code: 'provider_error',
          metadata: { provider_name: 'Google' },
        },
      }),
    );

    await expect(
      chatCompletion(OPENROUTER, requestOptions(), fetchImpl as unknown as typeof fetch),
    ).rejects.toMatchObject({
      status: 200,
      provider: 'Google',
      providerLabel: 'OpenRouter',
      code: 'provider_error',
      retryable: true,
      message: 'Provider returned error',
    });
  });

  it('распознаёт ответ, где есть только рассуждения модели', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        choices: [{ message: { content: '', reasoning: 'думаю над курсом…' } }],
      }),
    );

    await expect(
      chatCompletion(OPENROUTER, requestOptions(), fetchImpl as unknown as typeof fetch),
    ).rejects.toMatchObject({
      status: 200,
      message: expect.stringContaining('только рассуждения'),
    });
  });

  it('прерывает зависший запрос по таймауту', async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    await expect(
      chatCompletion(
        OPENROUTER,
        {
          ...requestOptions(),
          timeoutMs: 20,
        },
        fetchImpl as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({
      name: 'AiApiError',
      status: 0,
      message: expect.stringContaining('не ответила'),
    });
  });

  it('пробрасывает ручную отмену как AbortError', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
          controller.abort();
        }),
    );

    await expect(
      chatCompletion(
        OPENROUTER,
        {
          ...requestOptions(),
          signal: controller.signal,
          timeoutMs: 5_000,
        },
        fetchImpl as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('checkConnection', () => {
  it('делает короткий запрос и сообщает, что ключ принят', async () => {
    const fetchImpl = vi.fn(async () => answer('ок'));

    const result = await checkConnection(
      OPENROUTER,
      { model: 'test/model' },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result).toEqual({
      ok: true,
      message: expect.stringContaining('Ключ принят'),
    });

    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'test/model',
      temperature: 0,
      max_tokens: 8,
    });
  });

  it('не считает короткий ответ с рассуждениями ошибкой подключения', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        choices: [
          { finish_reason: 'length', message: { content: '', reasoning: 'думаю…' } },
        ],
      }),
    );

    const result = await checkConnection(
      OPENROUTER,
      { model: 'test/model' },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.ok).toBe(true);
    expect(result.message).toContain('Ключ принят');
  });

  it('объясняет отклонённый ключ', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { message: 'Invalid API key' } }, 401),
    );

    const result = await checkConnection(
      OPENROUTER,
      { model: 'test/model' },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.message).toContain('Ключ не принят');
    expect(result.message).toContain('401');
  });

  it('объясняет ненайденную модель', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { message: 'Model not found' } }, 404),
    );

    const result = await checkConnection(
      OPENROUTER,
      { model: 'missing/model' },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.message).toContain('Модель не найдена');
    expect(result.message).toContain('missing/model');
  });

  it('объясняет лимит запросов и Retry-After', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { message: 'Rate limit exceeded' } }, 429, {
        'Retry-After': '12',
      }),
    );

    const result = await checkConnection(
      OPENROUTER,
      { model: 'test/model' },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.message).toContain('Лимит запросов');
    expect(result.message).toContain('12 с');
  });

  it('понимает Retry-After в формате HTTP-даты', async () => {
    const retryAt = new Date(Date.now() + 30_000).toUTCString();
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { message: 'Rate limit exceeded' } }, 429, {
        'Retry-After': retryAt,
      }),
    );

    const result = await checkConnection(
      OPENROUTER,
      { model: 'test/model' },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/Повторите через (29|30|31) с/);
  });

  it('объясняет сеть и возможный CORS', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });

    const result = await checkConnection(
      OPENROUTER,
      { model: 'test/model' },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.message).toContain('Не удалось связаться');
    expect(result.message).toContain('CORS');
  });

  it('объясняет таймаут проверки', async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const result = await checkConnection(
      OPENROUTER,
      { model: 'test/model', timeoutMs: 20 },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.message).toContain('не ответила');
  });
});
