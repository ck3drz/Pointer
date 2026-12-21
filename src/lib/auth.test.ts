import { describe, expect, it } from 'vitest';
import {
  describeAuthError,
  describeLoginLinkError,
  isEmailCodeComplete,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  normalizeEmailCode,
  parseLoginLink,
  readAuthCode,
  readAuthError,
  validatePassword,
} from './auth';
import { authRedirectTo } from './supabase';

describe('describeAuthError', () => {
  it('переводит неверные учётные данные', () => {
    expect(describeAuthError('Invalid login credentials')).toBe('Неверная почта или пароль.');
  });

  it('объясняет неподтверждённую почту', () => {
    expect(describeAuthError('Email not confirmed')).toContain('Почта ещё не подтверждена');
  });

  it('распознаёт лимит отправки писем', () => {
    expect(describeAuthError('email rate limit exceeded')).toContain('Слишком много попыток');
  });

  it('объясняет просроченный или неверный код', () => {
    expect(describeAuthError('Token has expired or is invalid')).toContain('Код не подошёл');
    expect(describeAuthError('Invalid OTP')).toContain('Код не подошёл');
  });

  it('объясняет использованную ссылку', () => {
    expect(describeAuthError('Email link is invalid or has expired')).toContain('Ссылка устарела');
  });

  it('подсказывает про выключенный провайдер', () => {
    expect(describeAuthError('Provider is not enabled')).toContain('не включён в Supabase');
  });

  it('переводит сетевую ошибку', () => {
    expect(describeAuthError('TypeError: Failed to fetch')).toContain('Нет связи с Supabase');
  });

  it('объясняет слабый пароль', () => {
    expect(describeAuthError('Password should be at least 6 characters')).toContain(
      String(MIN_PASSWORD_LENGTH),
    );
  });

  it('не подтверждает существование аккаунта при регистрации', () => {
    const message = describeAuthError('User already registered');
    expect(message).toContain('Не удалось создать аккаунт');
    expect(message).not.toContain('уже есть');
  });

  it('объясняет, что новый пароль совпадает со старым', () => {
    expect(describeAuthError('New password should be different from the old password')).toContain(
      'совпадает с текущим',
    );
  });

  it('объясняет недоставленное письмо без SMTP', () => {
    expect(describeAuthError('Email address not authorized')).toContain('нет своего SMTP');
  });

  it('оставляет незнакомый текст для диагностики', () => {
    expect(describeAuthError('Something odd')).toBe('Не получилось войти: Something odd');
  });

  it('даёт запасной текст для пустого сообщения', () => {
    expect(describeAuthError('   ')).toBe('Не получилось войти. Попробуйте ещё раз.');
  });
});

describe('describeLoginLinkError', () => {
  it('объясняет сгоревшую ссылку через почтовый клиент', () => {
    expect(describeLoginLinkError('Token has expired or is invalid')).toContain('почтовый клиент');
    expect(describeLoginLinkError('Email link is invalid or has expired')).toContain(
      'почтовый клиент',
    );
  });

  it('не подменяет ошибку ссылки текстом про код', () => {
    expect(describeLoginLinkError('Token has expired or is invalid')).not.toContain('Код не подошёл');
  });

  it('остальные ошибки отдаёт общему переводчику', () => {
    expect(describeLoginLinkError('TypeError: Failed to fetch')).toContain('Нет связи с Supabase');
    expect(describeLoginLinkError('code verifier not found')).toContain('Ссылка открыта не там');
  });
});

describe('readAuthError', () => {
  it('читает error_description', () => {
    expect(readAuthError('?error=access_denied&error_description=Отказано')).toBe('Отказано');
  });

  it('падает обратно на error', () => {
    expect(readAuthError('?error=access_denied')).toBe('access_denied');
  });

  it('возвращает null без ошибки', () => {
    expect(readAuthError('?code=abc')).toBeNull();
    expect(readAuthError('')).toBeNull();
  });
});

describe('readAuthCode', () => {
  it('возвращает PKCE-код', () => {
    expect(readAuthCode('?code=abc123')).toBe('abc123');
  });

  it('возвращает null без кода', () => {
    expect(readAuthCode('?error=denied')).toBeNull();
  });
});

describe('validatePassword', () => {
  it('просит задать пароль', () => {
    expect(validatePassword('')).toBe('Задайте пароль.');
    expect(validatePassword('   ')).toBe('Задайте пароль.');
  });

  it('отклоняет короткий пароль', () => {
    expect(validatePassword('1234567')).toBe(
      `Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов.`,
    );
  });

  it('принимает пароль нужной длины', () => {
    expect(validatePassword('12345678')).toBeNull();
    expect(validatePassword('длинный пароль')).toBeNull();
  });

  it('отклоняет слишком длинный пароль', () => {
    expect(validatePassword('x'.repeat(MAX_PASSWORD_LENGTH + 1))).toBe(
      `Пароль слишком длинный: не больше ${MAX_PASSWORD_LENGTH} символов.`,
    );
  });

  it('не обрезает пробелы внутри пароля', () => {
    expect(validatePassword(' pass word ')).toBeNull();
  });
});

describe('authRedirectTo', () => {
  it('сохраняет подпапку GitHub Pages', () => {
    expect(authRedirectTo('https://user.github.io', '/Pointer/')).toBe(
      'https://user.github.io/Pointer/',
    );
  });

  it('дописывает слэш, если его нет', () => {
    expect(authRedirectTo('http://localhost:5173', '')).toBe('http://localhost:5173/');
  });
});

describe('normalizeEmailCode', () => {
  it('убирает пробелы и дефисы из вставленного кода', () => {
    expect(normalizeEmailCode(' 123 456 ')).toBe('123456');
    expect(normalizeEmailCode('123-456')).toBe('123456');
  });
});

describe('isEmailCodeComplete', () => {
  it('принимает 6–10 цифр', () => {
    expect(isEmailCodeComplete('123456')).toBe(true);
    expect(isEmailCodeComplete('123 456')).toBe(true);
    expect(isEmailCodeComplete('1234567890')).toBe(true);
  });

  it('отклоняет короткий, длинный и нецифровой код', () => {
    expect(isEmailCodeComplete('12345')).toBe(false);
    expect(isEmailCodeComplete('12345678901')).toBe(false);
    expect(isEmailCodeComplete('12a456')).toBe(false);
    expect(isEmailCodeComplete('')).toBe(false);
  });
});

describe('parseLoginLink', () => {
  const verifyLink =
    'https://project.supabase.co/auth/v1/verify?token=abc123&type=magiclink&redirect_to=https://site.example/';

  it('достаёт token и type из ссылки Supabase', () => {
    expect(parseLoginLink(verifyLink)).toEqual({
      kind: 'otp',
      tokenHash: 'abc123',
      type: 'magiclink',
    });
  });

  it('понимает token_hash и подтверждение регистрации', () => {
    expect(
      parseLoginLink(
        'https://project.supabase.co/auth/v1/verify?token_hash=hash456&type=signup',
      ),
    ).toEqual({ kind: 'otp', tokenHash: 'hash456', type: 'signup' });
  });

  it('принимает адрес приложения с ?code= после перехода', () => {
    expect(parseLoginLink('https://site.example/?code=pkce-code')).toEqual({
      kind: 'code',
      code: 'pkce-code',
    });
  });

  it('понимает собственный шаблон с token_hash на адресе сайта', () => {
    expect(
      parseLoginLink('https://site.example/auth/confirm?token_hash=hash789&type=email'),
    ).toEqual({ kind: 'otp', tokenHash: 'hash789', type: 'email' });
  });

  it('распутывает ссылку в обёртке Gmail', () => {
    const wrapped = `https://www.google.com/url?q=${encodeURIComponent(verifyLink)}&source=gmail`;
    expect(parseLoginLink(wrapped)).toEqual({
      kind: 'otp',
      tokenHash: 'abc123',
      type: 'magiclink',
    });
  });

  it('терпит пробелы и переносы вокруг ссылки', () => {
    expect(parseLoginLink(`  ${verifyLink}\n`)).toMatchObject({ kind: 'otp' });
  });

  it('находит ссылку в тексте письма', () => {
    const letter = `Здравствуйте!\n\nВойдите в поинтер: ${verifyLink}\n\nЕсли вы не запрашивали вход, просто проигнорируйте письмо.`;
    expect(parseLoginLink(letter)).toEqual({
      kind: 'otp',
      tokenHash: 'abc123',
      type: 'magiclink',
    });
  });

  it('возвращает null для мусора и неизвестного типа', () => {
    expect(parseLoginLink('https://site.example/')).toBeNull();
    expect(parseLoginLink('just some text')).toBeNull();
    expect(
      parseLoginLink('https://project.supabase.co/auth/v1/verify?token=abc&type=unknown'),
    ).toBeNull();
  });
});
