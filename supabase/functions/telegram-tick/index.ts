import {
  formatEveningMessage,
  formatMorningMessage,
  type TelegramDailyPlan,
} from '../_shared/telegram.ts';

const BOT_TOKEN = (Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim();
const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').trim();
const SUPABASE_ANON_KEY = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();

interface ReminderRow {
  user_id: string;
  chat_id: number;
  kind: 'morning' | 'evening';
  reminder_date: string;
  plan: unknown;
  tomorrow: unknown;
}

async function rpc(name: string, body: Record<string, unknown>): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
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

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  const secret = (request.headers.get('x-cron-secret') ?? '').trim();
  if (!secret) {
    return new Response('Unauthorized', { status: 401 });
  }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !BOT_TOKEN) {
    return new Response('Telegram notifications are not configured', { status: 503 });
  }

  const dueResponse = await rpc('get_due_telegram_reminders', { p_secret: secret });
  if (!dueResponse.ok) {
    return new Response('Unauthorized or unavailable', { status: dueResponse.status === 401 ? 401 : 502 });
  }

  let rows: ReminderRow[];
  try {
    rows = (await dueResponse.json()) as ReminderRow[];
  } catch {
    return new Response('Invalid response from database', { status: 502 });
  }

  let sent = 0;
  let failed = 0;

  for (const row of Array.isArray(rows) ? rows : []) {
    if (
      !row ||
      typeof row.user_id !== 'string' ||
      typeof row.chat_id !== 'number' ||
      (row.kind !== 'morning' && row.kind !== 'evening') ||
      typeof row.reminder_date !== 'string'
    ) {
      continue;
    }
    const text =
      row.kind === 'morning'
        ? formatMorningMessage(row.plan)
        : formatEveningMessage(row.plan, row.tomorrow);
    if (!text) continue;

    const ok = await sendMessage(row.chat_id, text);
    if (!ok) {
      failed += 1;
      continue;
    }
    const markResponse = await rpc('mark_telegram_reminder_sent', {
      p_secret: secret,
      p_user_id: row.user_id,
      p_reminder_date: row.reminder_date,
      p_kind: row.kind,
    });
    if (markResponse.ok) sent += 1;
    else failed += 1;
  }

  return Response.json({ sent, failed });
});

export type { TelegramDailyPlan };
