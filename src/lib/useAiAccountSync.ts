import { useCallback, useEffect, useRef, useState } from 'react';
import { AI_SETTINGS_CHANGED_EVENT, syncAiSettings } from './aiSync';

export function useAiAccountSync(userId: string | null, ready: boolean) {
  const [status, setStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const rerunRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const run = useCallback(async () => {
    if (!userId || !ready) return;
    if (inFlightRef.current) {
      rerunRef.current = true;
      return;
    }
    inFlightRef.current = true;
    setStatus('syncing');
    try {
      do {
        rerunRef.current = false;
        await syncAiSettings(userId);
      } while (rerunRef.current);
      setError(null);
      setStatus('synced');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStatus('error');
    } finally {
      inFlightRef.current = false;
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
    const onResume = () => void run();
    const onChanged = () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void run();
      }, 700);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void run();
    };
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
    window.addEventListener(AI_SETTINGS_CHANGED_EVENT, onChanged);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
      window.removeEventListener(AI_SETTINGS_CHANGED_EVENT, onChanged);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId, ready, run]);

  return { status, error, retry: run };
}
