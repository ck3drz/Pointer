import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState } from '../types';
import { buildTelegramDailyPlans, telegramDoneSignature } from './telegramPlans';
import {
  loadTelegramSubscription,
  saveTelegramDailyPlans,
  TELEGRAM_CHANGED_EVENT,
} from './telegram';

export type TelegramSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

/** Сохраняет зашифрованную проекцию планов, только если Telegram привязан и включён. */
export function useTelegramSync(
  userId: string | null,
  state: AppState,
  ready: boolean,
): { status: TelegramSyncStatus; error: string | null; retry: () => void } {
  const [status, setStatus] = useState<TelegramSyncStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const rerunRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const doneSignature = useMemo(
    () => telegramDoneSignature(state),
    [state],
  );

  const run = useCallback(async () => {
    if (!userId || !ready) return;
    if (inFlightRef.current) {
      rerunRef.current = true;
      return;
    }
    inFlightRef.current = true;
    setStatus('syncing');
    try {
      const subscription = await loadTelegramSubscription();
      if (!subscription.linked || !subscription.enabled) {
        setError(null);
        setStatus('idle');
        return;
      }
      const plans = buildTelegramDailyPlans(stateRef.current);
      await saveTelegramDailyPlans(plans);
      setError(null);
      setStatus('synced');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStatus('error');
    } finally {
      inFlightRef.current = false;
      if (rerunRef.current) {
        rerunRef.current = false;
        window.setTimeout(() => void run(), 0);
      }
    }
  }, [userId, ready]);

  useEffect(() => {
    if (!userId || !ready) {
      setStatus('idle');
      setError(null);
      return;
    }
    void run();
  }, [userId, ready, run]);

  useEffect(() => {
    if (!userId || !ready) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void run();
    }, 800);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [userId, ready, state.courses, state.schedule, doneSignature, run]);

  useEffect(() => {
    if (!userId || !ready) return;
    const onResume = () => void run();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void run();
    };
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
    window.addEventListener(TELEGRAM_CHANGED_EVENT, onResume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
      window.removeEventListener(TELEGRAM_CHANGED_EVENT, onResume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId, ready, run]);

  return { status, error, retry: run };
}
