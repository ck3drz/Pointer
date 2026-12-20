import { chatEndpoint, getAiProvider, type AiProviderId } from './aiProviders';

/** Подключение к OpenAI-совместимому API: ключ, провайдер и адрес своего сервера. */
export interface AiConnection {
  provider: AiProviderId;
  baseUrl?: string;
  apiKey: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  model: string;
  messages: ChatMessage[];
  signal?: AbortSignal;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface ChatResult {
  content: string;
  model?: string;
  usage?: ChatTokenUsage;
}

export interface ChatTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  /** Стоимость запроса в долларах, если провайдер её вернул (например, OpenRouter). */
  cost?: number;
}

export type ChatFn = (options: ChatOptions) => Promise<ChatResult>;

export class AiApiError extends Error {
  readonly status: number;
  readonly retryAfter: number | null;
  readonly provider: string | null;
  readonly providerLabel: string;
  readonly code: string | null;
  readonly retryable: boolean;
  /** Токены, потраченные на уже выполненные запросы до этой ошибки. */
  readonly usage?: ChatTokenUsage;
  readonly attempts?: number;

  constructor(
    status: number,
    message: string,
    retryAfter: number | null = null,
    details: {
      provider?: string | null;
      providerLabel?: string;
      code?: string | null;
      retryable?: boolean;
      usage?: ChatTokenUsage;
      attempts?: number;
    } = {},
  ) {
    super(message);
    this.name = 'AiApiError';
    this.status = status;
    this.retryAfter = retryAfter;
    this.provider = details.provider ?? null;
    this.providerLabel = details.providerLabel ?? 'Провайдер';
    this.code = details.code ?? null;
    this.retryable = details.retryable ?? false;
    this.usage = details.usage;
    this.attempts = details.attempts;
  }
}

function retryAfterSeconds(response: Response): number | null {
  const value = response.headers.get('retry-after')?.trim();
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
  const date = Date.parse(value);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

async function responseError(response: Response, providerLabel: string): Promise<AiApiError> {
  let detail = '';
  let provider: string | null = null;
  let code: string | null = null;

  try {
    const text = await response.text();
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed === 'object' && parsed !== null) {
        const root = parsed as Record<string, unknown>;
        const error = root.error;
        if (typeof error === 'object' && error !== null) {
          const record = error as Record<string, unknown>;
          if (typeof record.message === 'string') detail = record.message;
          if (typeof record.code === 'string' || typeof record.code === 'number') {
            code = String(record.code);
          }

          const metadata = record.metadata;
          if (typeof metadata === 'object' && metadata !== null) {
            const meta = metadata as Record<string, unknown>;
            if (typeof meta.provider_name === 'string') provider = meta.provider_name;
            if (!provider && typeof meta.provider === 'string') provider = meta.provider;
          }
        }
        if (!provider && typeof root.provider === 'string') provider = root.provider;
        if (!detail && typeof root.message === 'string') detail = root.message;
        if (!detail && typeof root.detail === 'string') detail = root.detail;
        if (!code && (typeof root.code === 'string' || typeof root.code === 'number')) {
          code = String(root.code);
        }
        if (!detail) detail = text;
      } else {
        detail = text;
      }
    } catch {
      detail = text;
    }
  } catch {
    detail = '';
  }

  const message = detail.trim() || `${providerLabel} вернул HTTP ${response.status}.`;
  return new AiApiError(response.status, message, retryAfterSeconds(response), {
    provider,
    providerLabel,
    code,
    retryable: response.status === 408 || response.status === 429 || response.status >= 500,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function contentFromMessage(message: Record<string, unknown> | null): string {
  if (!message) return '';
  const content = message.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        return isRecord(part) && typeof part.text === 'string' ? part.text : '';
      })
      .join('');
  }
  return '';
}

interface ParsedCompletion {
  content: string;
  model?: string;
  usage?: ChatTokenUsage;
  finishReason?: string;
  hasReasoning: boolean;
  error?: { message: string; code?: string; provider?: string };
}

function parseCompletion(value: unknown): ParsedCompletion {
  if (!isRecord(value)) return { content: '', hasReasoning: false };

  const model = typeof value.model === 'string' ? value.model : undefined;
  const rawUsage = isRecord(value.usage) ? value.usage : null;
  const promptTokens =
    rawUsage && typeof rawUsage.prompt_tokens === 'number' && rawUsage.prompt_tokens >= 0
      ? rawUsage.prompt_tokens
      : rawUsage && typeof rawUsage.input_tokens === 'number' && rawUsage.input_tokens >= 0
        ? rawUsage.input_tokens
        : undefined;
  const completionTokens =
    rawUsage && typeof rawUsage.completion_tokens === 'number' && rawUsage.completion_tokens >= 0
      ? rawUsage.completion_tokens
      : rawUsage && typeof rawUsage.output_tokens === 'number' && rawUsage.output_tokens >= 0
        ? rawUsage.output_tokens
        : undefined;
  const totalTokens =
    rawUsage && typeof rawUsage.total_tokens === 'number' && rawUsage.total_tokens >= 0
      ? rawUsage.total_tokens
      : promptTokens !== undefined && completionTokens !== undefined
        ? promptTokens + completionTokens
        : undefined;
  const rawCost = rawUsage?.cost;
  const cost =
    typeof rawCost === 'number' && Number.isFinite(rawCost) && rawCost >= 0 ? rawCost : undefined;
  const usage =
    promptTokens !== undefined ||
    completionTokens !== undefined ||
    totalTokens !== undefined ||
    cost !== undefined
      ? { promptTokens, completionTokens, totalTokens, ...(cost !== undefined ? { cost } : {}) }
      : undefined;

  const rootError = value.error;
  if (isRecord(rootError) && typeof rootError.message === 'string') {
    const metadata = isRecord(rootError.metadata) ? rootError.metadata : null;
    return {
      content: '',
      model,
      usage,
      hasReasoning: false,
      error: {
        message: rootError.message,
        ...(typeof rootError.code === 'string' || typeof rootError.code === 'number'
          ? { code: String(rootError.code) }
          : {}),
        ...(metadata && typeof metadata.provider_name === 'string'
          ? { provider: metadata.provider_name }
          : {}),
      },
    };
  }

  const choices = value.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    return { content: '', model, usage, hasReasoning: false };
  }

  const first = choices[0];
  if (!isRecord(first)) return { content: '', model, usage, hasReasoning: false };

  const finishReason = typeof first.finish_reason === 'string' ? first.finish_reason : undefined;
  const choiceError = first.error;
  if (isRecord(choiceError)) {
    const metadata = isRecord(choiceError.metadata) ? choiceError.metadata : null;
    return {
      content: '',
      model,
      usage,
      finishReason,
      hasReasoning: false,
      error: {
        message:
          typeof choiceError.message === 'string'
            ? choiceError.message
            : 'Провайдер вернул ошибку внутри ответа.',
        ...(typeof choiceError.code === 'string' || typeof choiceError.code === 'number'
          ? { code: String(choiceError.code) }
          : {}),
        ...(metadata && typeof metadata.provider_name === 'string'
          ? { provider: metadata.provider_name }
          : {}),
      },
    };
  }

  const message = isRecord(first.message) ? first.message : null;
  const content = contentFromMessage(message) || (typeof first.text === 'string' ? first.text : '');
  const hasReasoning = Boolean(
    message && typeof message.reasoning === 'string' && message.reasoning.trim(),
  );

  return { content, model, usage, finishReason, hasReasoning };
}

function emptyResponseMessage(completion: ParsedCompletion): string {
  if (completion.finishReason === 'length' || completion.finishReason === 'max_tokens') {
    return 'Модель обрезала ответ по лимиту токенов. Повторите запрос или выберите другую модель.';
  }
  if (completion.finishReason === 'content_filter') {
    return 'Модель отклонила запрос из-за фильтра содержимого. Переформулируйте тему курса.';
  }
  if (completion.hasReasoning) {
    return 'Модель вернула только рассуждения без текста ответа. Попробуйте другую модель.';
  }
  return 'Модель вернула пустой ответ. Повторите запрос или выберите другую модель.';
}

export const DEFAULT_TIMEOUT_MS = 120_000;

interface TimeoutGuard {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): TimeoutGuard {
  const controller = new AbortController();
  let timedOut = false;

  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forwardAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    },
  };
}

function timeoutError(timeoutMs: number, providerLabel: string): AiApiError {
  const seconds = Math.round(timeoutMs / 1000);
  return new AiApiError(
    0,
    `Модель не ответила за ${seconds} с. Попробуйте другую модель или повторите запрос позже.`,
    null,
    { providerLabel },
  );
}

/**
 * Некоторые модели не принимают temperature или требуют другой лимит токенов.
 * Вместо выбора модели «на глаз» один раз перестраиваем тело по тексту ошибки.
 */
function adjustBodyForParameters(
  errorText: string,
  body: Record<string, unknown>,
): Record<string, unknown> | null {
  if (!/unsupported|not support|invalid/i.test(errorText)) return null;

  const next = { ...body };
  let changed = false;

  if (next.temperature !== undefined && /temperature/i.test(errorText)) {
    delete next.temperature;
    changed = true;
  }

  if (next.max_tokens !== undefined && /max_tokens/i.test(errorText)) {
    next.max_completion_tokens = next.max_tokens;
    delete next.max_tokens;
    changed = true;
  } else if (
    next.max_completion_tokens !== undefined &&
    /max_completion_tokens/i.test(errorText)
  ) {
    next.max_tokens = next.max_completion_tokens;
    delete next.max_completion_tokens;
    changed = true;
  }

  return changed ? next : null;
}

export const CONNECTION_CHECK_TIMEOUT_MS = 20_000;

export interface ConnectionCheckOptions {
  model: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ConnectionCheckResult {
  ok: boolean;
  message: string;
}

function connectionCheckError(error: AiApiError, model: string): string {
  const detail = error.message.trim();

  if (error.status === 401 || error.status === 403) {
    return `Ключ не принят (HTTP ${error.status}). Проверьте ключ и доступ к модели «${model}».`;
  }
  if (
    error.status === 404 ||
    /(?:model|модель)[^.\n]{0,60}(?:not found|does not exist|unknown|invalid)/i.test(detail) ||
    /(?:not found|unknown model|does not exist)[^.\n]{0,60}model/i.test(detail)
  ) {
    return `Модель не найдена (HTTP ${error.status || '—'}). Проверьте ID модели «${model}» и адрес API.`;
  }
  if (error.status === 429) {
    const wait = error.retryAfter
      ? ` Повторите через ${error.retryAfter} с.`
      : ' Попробуйте позже.';
    return `Лимит запросов исчерпан (HTTP 429).${wait} Или выберите другую модель.`;
  }
  if (error.status === 402) {
    return 'У провайдера закончился баланс или платный тариф: проверьте кредиты аккаунта.';
  }
  if (error.status === 0) {
    if (/не ответила/.test(detail)) return detail;
    return `${detail} Возможно, сервис не разрешает запросы из браузера (CORS) или нет сети.`;
  }
  if (error.status >= 500) {
    return `Сервис временно недоступен (HTTP ${error.status}). Попробуйте позже.`;
  }
  return detail || `Провайдер вернул ошибку HTTP ${error.status}.`;
}

/**
 * Короткий пробный запрос к выбранной модели: проверяет ключ, доступ к модели и сеть,
 * не требуя темы курса и не создавая черновик.
 */
export async function checkConnection(
  connection: AiConnection,
  options: ConnectionCheckOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<ConnectionCheckResult> {
  try {
    const result = await chatCompletion(
      connection,
      {
        model: options.model,
        messages: [{ role: 'user', content: 'Ответь одним словом: ок' }],
        temperature: 0,
        maxTokens: 8,
        timeoutMs: options.timeoutMs ?? CONNECTION_CHECK_TIMEOUT_MS,
        signal: options.signal,
      },
      fetchImpl,
    );

    return {
      ok: true,
      message: `Ключ принят: модель ${result.model?.trim() || options.model} ответила.`,
    };
  } catch (error) {
    if (error instanceof AiApiError) {
      // Модели с рассуждениями могут израсходовать 8 токенов на reasoning и не выдать текст.
      if (
        error.status === 200 &&
        (/лимиту токенов/.test(error.message) || /только рассуждения/.test(error.message))
      ) {
        return {
          ok: true,
          message: `Ключ принят: модель ${options.model} ответила, но короткого лимита не хватило для текста.`,
        };
      }
      return { ok: false, message: connectionCheckError(error, options.model) };
    }
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, message: 'Проверка подключения отменена.' };
    }
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Не удалось проверить подключение.',
    };
  }
}

export async function chatCompletion(
  connection: AiConnection,
  options: ChatOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<ChatResult> {
  const provider = getAiProvider(connection.provider);
  const endpoint = chatEndpoint(provider.id, connection.baseUrl ?? '');

  if (!endpoint) {
    throw new AiApiError(
      0,
      `Укажите адрес сервера с OpenAI-совместимым API для «${provider.label}».`,
      null,
      { providerLabel: provider.label },
    );
  }

  const apiKey = connection.apiKey.trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.headers ?? {}),
  };

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
    if (provider.id === 'anthropic') headers['x-api-key'] = apiKey;
  }

  if (provider.id === 'openrouter' && typeof window !== 'undefined') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'pointer';
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const guard = withTimeout(options.signal, timeoutMs);

  const body: Record<string, unknown> = {
    model: options.model,
    messages: options.messages,
    temperature: options.temperature ?? 0.4,
  };
  if (provider.id === 'openrouter') {
    // OpenRouter присылает usage.cost только при явном запросе учёта токенов.
    body.usage = { include: true };
  }
  body[provider.tokenParam] = options.maxTokens ?? 4096;

  async function send(payload: Record<string, unknown>): Promise<Response> {
    try {
      return await fetchImpl(endpoint as string, {
        method: 'POST',
        signal: guard.signal,
        headers,
        body: JSON.stringify(payload),
      });
    } catch (error) {
      if (guard.didTimeout()) throw timeoutError(timeoutMs, provider.label);
      if ((error as Error).name === 'AbortError') throw error;
      throw new AiApiError(
        0,
        `Не удалось связаться с ${provider.label}. Проверьте интернет, VPN или блокировку запросов браузером.`,
        null,
        { providerLabel: provider.label },
      );
    }
  }

  try {
    let response = await send(body);
    if (response.status === 400) {
      const adjusted = adjustBodyForParameters(await response.clone().text(), body);
      if (adjusted) response = await send(adjusted);
    }

    if (!response.ok) throw await responseError(response, provider.label);

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      if (guard.didTimeout()) throw timeoutError(timeoutMs, provider.label);
      if ((error as Error).name === 'AbortError') throw error;
      throw new AiApiError(
        response.status,
        `${provider.label} вернул ответ, который не является JSON.`,
        null,
        { providerLabel: provider.label },
      );
    }

    const completion = parseCompletion(payload);

    if (completion.error) {
      throw new AiApiError(
        response.status,
        completion.error.message,
        retryAfterSeconds(response),
        {
          provider: completion.error.provider ?? null,
          providerLabel: provider.label,
          code: completion.error.code ?? null,
          retryable: true,
          ...(completion.usage ? { usage: completion.usage } : {}),
        },
      );
    }

    if (!completion.content.trim()) {
      throw new AiApiError(response.status, emptyResponseMessage(completion), null, {
        providerLabel: provider.label,
        retryable: true,
        ...(completion.usage ? { usage: completion.usage } : {}),
      });
    }

    return { content: completion.content, model: completion.model, usage: completion.usage };
  } finally {
    guard.cleanup();
  }
}
