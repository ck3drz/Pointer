const BOT_TOKEN = (Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim();
const WEBHOOK_SECRET = (Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '').trim();
const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').trim();
const SUPABASE_ANON_KEY = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();

async function sha256(text: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

async function secretsEqual(left: string, right: string): Promise<boolean> {
  if (!left || !right) return false;
  const [a, b] = await Promise.all([sha256(left), sha256(right)]);
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

async function sendMessage(chatId: number, text: string): Promise<boolean> {
  if (!BOT_TOKEN) return false;
  const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    }),
  });
  return response.ok;
}

async function bindChat(token: string, chatId: number): Promise<boolean> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/bind_telegram_chat`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_token: token, p_chat_id: chatId }),
  });
  return response.ok;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  if (!WEBHOOK_SECRET) {
    return new Response('Webhook is not configured', { status: 503 });
  }
  const secretHeader = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!(await secretsEqual(secretHeader, WEBHOOK_SECRET))) {
    return new Response('Forbidden', { status: 403 });
  }

  let update: UnknownRecord;
  try {
    update = (await request.json()) as UnknownRecord;
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  const message = asRecord(update.message);
  const chat = asRecord(message?.chat);
  const chatId = typeof chat?.id === 'number' && Number.isSafeInteger(chat.id) ? chat.id : null;
  const chatType = typeof chat?.type === 'string' ? chat.type : '';
  const text = typeof message?.text === 'string' ? message.text.trim() : '';

  if (!chatId || chatType !== 'private' || !text) {
    return new Response('ok');
  }

  const match = /^\/start(?:\s+([a-f0-9]{64}))?$/i.exec(text);
  if (!match) {
    return new Response('ok');
  }
  const token = match[1]?.toLowerCase() ?? '';
  if (!token) {
    await sendMessage(
      chatId,
      'Чтобы привязать аккаунт, откройте настройки поинтера → Telegram-уведомления и перейдите по ссылке.',
    );
    return new Response('ok');
  }

  const bound = await bindChat(token, chatId);
  await sendMessage(
    chatId,
    bound
      ? 'Аккаунт привязан. Напоминания о занятиях будут приходить сюда.'
      : 'Не удалось привязать аккаунт: ссылка устарела или уже использована. Получите новую в настройках поинтера.',
  );
  return new Response('ok');
});

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}
