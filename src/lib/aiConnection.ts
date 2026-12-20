import type { ConnectionCheckResult } from './aiApi';

export type ConnectionResultCode = 'ok' | 'auth' | 'model' | 'limit' | 'network' | 'unknown';

export interface FriendlyConnectionResult {
  ok: boolean;
  code: ConnectionResultCode;
  title: string;
  message: string;
}

export function formatConnectionResult(result: ConnectionCheckResult): FriendlyConnectionResult {
  if (result.ok) {
    return {
      ok: true,
      code: 'ok',
      title: 'Подключение проверено',
      message: 'Провайдер отвечает, конфигурация готова к использованию.',
    };
  }

  const detail = result.message;
  if (/Ключ не принят|401|403|invalid api key|unauthorized/i.test(detail)) {
    return {
      ok: false,
      code: 'auth',
      title: 'Провайдер отклонил ключ',
      message: 'Проверьте API-ключ и попробуйте снова.',
    };
  }
  if (/Модель не найдена|model[^.\n]{0,40}not found|404/i.test(detail)) {
    return {
      ok: false,
      code: 'model',
      title: 'Модель не найдена',
      message: 'Проверьте идентификатор модели у выбранного провайдера.',
    };
  }
  if (/Лимит|баланс|429|402|кредит/i.test(detail)) {
    return {
      ok: false,
      code: 'limit',
      title: 'Провайдер отклонил запрос из-за лимита или баланса.',
      message: 'Проверьте аккаунт у выбранного сервиса.',
    };
  }
  if (/связаться|сеть|интернет|CORS|вовремя|не ответил|отменен|abort/i.test(detail)) {
    return {
      ok: false,
      code: 'network',
      title: 'Не удалось проверить подключение',
      message: 'Проверьте интернет и повторите попытку.',
    };
  }
  return {
    ok: false,
    code: 'unknown',
    title: 'Не удалось проверить подключение',
    message: 'Проверьте настройки и повторите попытку.',
  };
}
