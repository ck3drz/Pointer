import type { EmailOtpType, SupabaseClient, User } from '@supabase/supabase-js';
import { loadSupabase } from './supabase';
import { clearSensitiveLocalData } from './privacy';

export interface AuthUser {
  id: string;
  email: string;
}

export const AUTH_ERROR_KEY = 'pointer/auth-error';

/** Supabase по умолчанию разрешает 6 символов; 8 — наш минимум. */
export const MIN_PASSWORD_LENGTH = 8;
/** Ограничиваем длину, чтобы гигантская строка не уходила в форму входа. */
export const MAX_PASSWORD_LENGTH = 256;

export function toAuthUser(user: User | null | undefined): AuthUser | null {
  if (!user) return null;
  return { id: user.id, email: user.email ?? '' };
}

/** Supabase отдаёт ошибки по-английски; переводим частые случаи на русский. */
export function describeAuthError(message?: string | null): string {
  const text = (message ?? '').trim();
  if (!text) return 'Не получилось войти. Попробуйте ещё раз.';

  const lower = text.toLowerCase();
  const has = (...needles: string[]) => needles.some((needle) => lower.includes(needle));

  if (has('invalid login credentials')) return 'Неверная почта или пароль.';
  if (
    has(
      'password should be at least',
      'password is too short',
      'weak password',
      'password too short',
    )
  ) {
    return `Пароль слишком простой: нужно не меньше ${MIN_PASSWORD_LENGTH} символов.`;
  }
  if (has('different from the old password', 'same password')) {
    return 'Новый пароль совпадает с текущим — задайте другой.';
  }
  if (has('email address not authorized')) {
    return 'Этот адрес не может получить письмо: в Supabase нет своего SMTP. Входите по паролю.';
  }
  if (has('token has expired or is invalid', 'invalid otp', 'otp expired', 'invalid token')) {
    return 'Код не подошёл или уже истёк. Запросите новый.';
  }
  if (has('email link is invalid or has expired', 'link has expired')) {
    return 'Ссылка устарела или уже использована. Запросите новую.';
  }
  if (has('code verifier', 'invalid flow state', 'flow state', 'pkce')) {
    return 'Ссылка открыта не там, где запрашивали вход. Запросите новую и вставьте её в приложение, не открывая.';
  }
  if (has('email not confirmed')) return 'Почта ещё не подтверждена — откройте письмо со ссылкой.';
  if (has('user already registered')) {
    return 'Не удалось создать аккаунт. Если почта уже используется, войдите или восстановите пароль.';
  }
  if (has('signups not allowed', 'signup is disabled')) return 'Регистрация выключена в настройках проекта Supabase.';
  if (has('email address is invalid', 'invalid email', 'unable to validate email')) {
    return 'Проверьте адрес почты.';
  }
  if (has('rate limit', 'too many requests', 'over_email_send_rate_limit')) {
    return 'Слишком много попыток. Подождите минуту и повторите.';
  }
  if (has('provider is not enabled', 'unsupported provider')) {
    return 'Этот способ входа не включён в Supabase.';
  }
  if (has('redirect_uri_mismatch', 'redirect url')) {
    return 'Адрес возврата не совпадает с настройками OAuth в Supabase и Google.';
  }
  if (has('failed to fetch', 'networkerror', 'load failed', 'fetch failed')) {
    return 'Нет связи с Supabase. Проверьте интернет и повторите.';
  }
  if (has('database error')) return 'Supabase вернул ошибку базы. Попробуйте позже.';

  return `Не получилось войти: ${text}`;
}

/** Читает ошибку из query после возврата с OAuth или из письма. */
export function readAuthError(search: string): string | null {
  const params = new URLSearchParams(search);
  const description = params.get('error_description') ?? params.get('error');
  if (!description) return null;
  return description.trim() || null;
}

export function readAuthCode(search: string): string | null {
  const code = new URLSearchParams(search).get('code');
  return code ? code.trim() || null : null;
}

async function requireClient(): Promise<SupabaseClient> {
  const client = await loadSupabase();
  if (!client) throw new Error('Supabase не настроен: нет VITE_SUPABASE_URL или анонимного ключа.');
  return client;
}

/**
 * Ошибка для вставленной ссылки: стандартный текст про «код» тут путает,
 * а частая причина — почтовый клиент или его предпросмотр, который открыл
 * ссылку раньше пользователя.
 */
export function describeLoginLinkError(message?: string | null): string {
  const text = (message ?? '').toLowerCase();
  const burned =
    text.includes('token has expired or is invalid') ||
    text.includes('invalid otp') ||
    text.includes('otp expired') ||
    text.includes('email link is invalid') ||
    text.includes('link has expired');
  if (burned) {
    return 'Ссылка уже использована или устарела. Скорее всего, её открыл почтовый клиент или предпросмотр — запросите новую и вставьте, не открывая.';
  }
  return describeAuthError(message);
}

export async function sendMagicLink(email: string, redirectTo: string): Promise<void> {
  const client = await requireClient();
  const { error } = await client.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: redirectTo },
  });
  if (error) throw new Error(describeAuthError(error.message));
}

/** Убирает пробелы и дефисы, чтобы код можно было вставить из письма как есть. */
export function normalizeEmailCode(value: string): string {
  return value.replace(/[\s-]/g, '');
}

/** Supabase присылает 6 цифр по умолчанию; длину можно поднять до 10. */
export function isEmailCodeComplete(value: string): boolean {
  return /^\d{6,10}$/.test(normalizeEmailCode(value));
}

/**
 * Вход по коду из письма. В отличие от ссылки, код вводят прямо в приложении,
 * поэтому он работает в установленной PWA, где ссылка открывается в браузере.
 */
export async function verifyEmailCode(email: string, code: string): Promise<void> {
  const token = normalizeEmailCode(code);
  if (!isEmailCodeComplete(token)) {
    throw new Error('Введите код из письма: это 6 цифр.');
  }
  const client = await requireClient();
  const { error } = await client.auth.verifyOtp({
    email: email.trim(),
    token,
    type: 'email',
  });
  if (error) throw new Error(describeAuthError(error.message));
}

const LOGIN_LINK_TYPES: readonly EmailOtpType[] = ['magiclink', 'signup', 'email', 'invite'];

export type ParsedLoginLink =
  | { kind: 'otp'; tokenHash: string; type: EmailOtpType }
  | { kind: 'code'; code: string };

function isLoginLinkType(value: string | null): value is EmailOtpType {
  return value !== null && (LOGIN_LINK_TYPES as readonly string[]).includes(value);
}

const WRAPPER_PARAMS = ['q', 'url', 'u', 'target', 'redirect'];

function extractLoginLink(text: string, depth = 0): ParsedLoginLink | null {
  const urls = text.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
  for (const raw of urls) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.pathname.endsWith('/auth/v1/verify')) {
      const tokenHash = url.searchParams.get('token_hash') ?? url.searchParams.get('token');
      const type = url.searchParams.get('type');
      if (tokenHash && isLoginLinkType(type)) return { kind: 'otp', tokenHash, type };
      continue;
    }
    const tokenHash = url.searchParams.get('token_hash');
    const type = url.searchParams.get('type');
    if (tokenHash && isLoginLinkType(type)) return { kind: 'otp', tokenHash, type };
    const code = url.searchParams.get('code');
    if (code) return { kind: 'code', code };
    // Gmail и подобные клиенты оборачивают ссылку в свой редирект.
    if (depth < 2) {
      for (const key of WRAPPER_PARAMS) {
        const inner = url.searchParams.get(key);
        if (!inner) continue;
        const found = extractLoginLink(inner, depth + 1);
        if (found) return found;
      }
    }
  }
  return null;
}

/**
 * Разбирает ссылку из письма: исходную verify-ссылку Supabase (её можно
 * вставить, не открывая) или адрес приложения с ?code= после перехода.
 * Умеет доставать ссылку из обёрток почтовых клиентов вроде Gmail.
 */
export function parseLoginLink(input: string): ParsedLoginLink | null {
  let text = input.trim();
  if (!text) return null;
  for (let pass = 0; pass < 3; pass += 1) {
    const found = extractLoginLink(text);
    if (found) return found;
    let decoded: string;
    try {
      decoded = decodeURIComponent(text);
    } catch {
      break;
    }
    if (decoded === text) break;
    text = decoded;
  }
  return null;
}

/**
 * Вход по скопированной ссылке из письма — работает с шаблонами Supabase
 * по умолчанию и не требует, чтобы ссылка открывалась в этом же приложении.
 */
export async function signInWithLoginLink(input: string): Promise<void> {
  const parsed = parseLoginLink(input);
  if (!parsed) {
    throw new Error('Не получилось найти ссылку для входа. Скопируйте её из письма целиком.');
  }
  const client = await requireClient();
  const result =
    parsed.kind === 'otp'
      ? await client.auth.verifyOtp({ token_hash: parsed.tokenHash, type: parsed.type })
      : await client.auth.exchangeCodeForSession(parsed.code);
  if (result.error) throw new Error(describeLoginLinkError(result.error.message));
}

/** Проверяет пароль до запроса: так пользователь видит ошибку сразу. */
export function validatePassword(password: string): string | null {
  if (!password.trim()) return 'Задайте пароль.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Пароль слишком длинный: не больше ${MAX_PASSWORD_LENGTH} символов.`;
  }
  return null;
}

export interface SignUpResult {
  /** Проект требует подтверждения почты и не выдал сессию. */
  needsConfirmation: boolean;
}

/**
 * Регистрация по почте и паролю. Когда в Supabase выключено подтверждение
 * почты, сессия выдаётся сразу и письмо не отправляется — это и нужно PWA.
 */
export async function signUpWithPassword(
  email: string,
  password: string,
): Promise<SignUpResult> {
  const problem = validatePassword(password);
  if (problem) throw new Error(problem);
  const client = await requireClient();
  const { data, error } = await client.auth.signUp({ email: email.trim(), password });
  if (error) throw new Error(describeAuthError(error.message));
  return { needsConfirmation: !data.session };
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const client = await requireClient();
  const { error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(describeAuthError(error.message));
}

/** Меняет пароль текущего пользователя; сессия при этом сохраняется. */
export async function updatePassword(password: string): Promise<void> {
  const problem = validatePassword(password);
  if (problem) throw new Error(problem);
  const client = await requireClient();
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new Error(describeAuthError(error.message));
}

export async function signInWithGoogle(redirectTo: string): Promise<void> {
  const client = await requireClient();
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw new Error(describeAuthError(error.message));
}

export async function signOut(): Promise<void> {
  const client = await loadSupabase();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw new Error(describeAuthError(error.message));
  clearSensitiveLocalData();
}

/** Убирает ?code=... и ?error=... из адреса после обмена кода на сессию. */
export function cleanAuthParams(): void {
  const url = new URL(window.location.href);
  const keys = ['code', 'error', 'error_description', 'error_code', 'state', 'type'];
  let changed = false;
  for (const key of keys) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (!changed) return;
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}
