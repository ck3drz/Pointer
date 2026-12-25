import type { TelegramDailyPlan } from './telegramPlans';
import { loadSupabase } from './supabase';

export const TELEGRAM_CHANGED_EVENT = 'pointer:telegram-changed';

export interface TelegramSubscription {
  linked: boolean;
  enabled: boolean;
  timezone: string;
  morningTime: string;
  eveningTime: string;
}

export interface TelegramLinkToken {
  token: string;
  expiresAt: string;
}

const DEFAULT_SUBSCRIPTION: TelegramSubscription = {
  linked: false,
  enabled: false,
  timezone: 'Europe/Moscow',
  morningTime: '09:00',
  eveningTime: '21:00',
};

export function telegramBotUsername(): string | null {
  const raw = (import.meta.env.VITE_TELEGRAM_BOT_USERNAME ?? '').trim().replace(/^@/, '');
  return raw || null;
}

export function telegramBotLink(token: string): string | null {
  const username = telegramBotUsername();
  if (!username) return null;
  return `https://t.me/${encodeURIComponent(username)}?start=${encodeURIComponent(token)}`;
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
  } catch {
    return 'Europe/Moscow';
  }
}

export function notifyTelegramChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TELEGRAM_CHANGED_EVENT));
}

function normalizeSubscription(value: unknown): TelegramSubscription {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_SUBSCRIPTION };
  const record = value as Record<string, unknown>;
  return {
    linked: record.linked === true,
    enabled: record.enabled === true,
    timezone:
      typeof record.timezone === 'string' && record.timezone
        ? record.timezone
        : DEFAULT_SUBSCRIPTION.timezone,
    morningTime:
      typeof record.morningTime === 'string' && record.morningTime
        ? record.morningTime
        : DEFAULT_SUBSCRIPTION.morningTime,
    eveningTime:
      typeof record.eveningTime === 'string' && record.eveningTime
        ? record.eveningTime
        : DEFAULT_SUBSCRIPTION.eveningTime,
  };
}

function errorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error && cause.message) return cause.message;
  if (typeof cause === 'object' && cause !== null && 'message' in cause) {
    const message = (cause as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

async function requireClient() {
  const client = await loadSupabase();
  if (!client) throw new Error('Аккаунты не настроены в этой сборке.');
  return client;
}

export async function loadTelegramSubscription(): Promise<TelegramSubscription> {
  const client = await requireClient();
  const { data, error } = await client.rpc('get_telegram_subscription');
  if (error) throw new Error(errorMessage(error, 'Не удалось проверить подключение Telegram.'));
  return normalizeSubscription(data);
}

export async function createTelegramLinkToken(): Promise<TelegramLinkToken> {
  const client = await requireClient();
  const { data, error } = await client.rpc('create_telegram_link_token');
  if (error) throw new Error(errorMessage(error, 'Не удалось создать ссылку для Telegram.'));
  if (
    typeof data !== 'object' ||
    data === null ||
    typeof (data as { token?: unknown }).token !== 'string' ||
    typeof (data as { expiresAt?: unknown }).expiresAt !== 'string'
  ) {
    throw new Error('Сервер вернул некорректную ссылку привязки.');
  }
  return {
    token: (data as { token: string }).token,
    expiresAt: (data as { expiresAt: string }).expiresAt,
  };
}

export async function updateTelegramSettings(settings: {
  enabled: boolean;
  timezone: string;
  morningTime: string;
  eveningTime: string;
}): Promise<TelegramSubscription> {
  const client = await requireClient();
  const { data, error } = await client.rpc('update_telegram_settings', {
    p_enabled: settings.enabled,
    p_timezone: settings.timezone,
    p_morning_time: settings.morningTime,
    p_evening_time: settings.eveningTime,
  });
  if (error) throw new Error(errorMessage(error, 'Не удалось сохранить настройки Telegram.'));
  return normalizeSubscription(data);
}

export async function unlinkTelegram(): Promise<void> {
  const client = await requireClient();
  const { error } = await client.rpc('unlink_telegram');
  if (error) throw new Error(errorMessage(error, 'Не удалось отвязать Telegram.'));
}

export async function saveTelegramDailyPlans(
  plans: TelegramDailyPlan[],
): Promise<number> {
  const client = await requireClient();
  const { data, error } = await client.rpc('save_telegram_daily_plans', { p_plans: plans });
  if (error) throw new Error(errorMessage(error, 'Не удалось сохранить проекцию планов.'));
  if (typeof data === 'object' && data !== null && typeof (data as { saved?: unknown }).saved === 'number') {
    return (data as { saved: number }).saved;
  }
  return plans.length;
}
