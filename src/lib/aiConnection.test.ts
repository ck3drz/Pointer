import { describe, expect, it } from 'vitest';
import { formatConnectionResult } from './aiConnection';

describe('formatConnectionResult', () => {
  it('возвращает понятный успех', () => {
    expect(formatConnectionResult({ ok: true, message: 'Ключ принят: модель ответила.' })).toEqual({
      ok: true,
      code: 'ok',
      title: 'Подключение проверено',
      message: 'Провайдер отвечает, конфигурация готова к использованию.',
    });
  });

  it('различает неверный ключ, модель, лимит и сеть', () => {
    expect(
      formatConnectionResult({ ok: false, message: 'Ключ не принят (HTTP 401).' }),
    ).toMatchObject({
      code: 'auth',
      title: 'Провайдер отклонил ключ',
      message: 'Проверьте API-ключ и попробуйте снова.',
    });
    expect(
      formatConnectionResult({ ok: false, message: 'Модель не найдена (HTTP 404).' }),
    ).toMatchObject({
      code: 'model',
      title: 'Модель не найдена',
      message: 'Проверьте идентификатор модели у выбранного провайдера.',
    });
    expect(
      formatConnectionResult({ ok: false, message: 'Лимит запросов исчерпан (HTTP 429).' }),
    ).toMatchObject({
      code: 'limit',
      title: 'Провайдер отклонил запрос из-за лимита или баланса.',
      message: 'Проверьте аккаунт у выбранного сервиса.',
    });
    expect(
      formatConnectionResult({ ok: false, message: 'Не удалось связаться с провайдером.' }),
    ).toMatchObject({
      code: 'network',
      title: 'Не удалось проверить подключение',
      message: 'Проверьте интернет и повторите попытку.',
    });
  });
});
