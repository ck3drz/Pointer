import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { AppState } from '../types';
import { syncAccountState } from './cloudSync';
import type { CloudSyncStatus } from './syncStatus';
import { loadLastSyncedAt, saveLastSyncedAt } from './syncStorage';
import type { ConflictResolutions, SyncConflict } from './syncReconciliation';

export type { CloudSyncStatus } from './syncStatus';

function statesEqual(left: AppState, right: AppState): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function toResolutions(
  conflicts: SyncConflict[],
  sideFor: (conflict: SyncConflict) => 'local' | 'remote',
): ConflictResolutions {
  const resolutions: ConflictResolutions = {};
  for (const conflict of conflicts) {
    resolutions[conflict.key] = {
      side: sideFor(conflict),
      local: conflict.local,
      remote: conflict.remote,
      ...(conflict.localGuard === undefined ? {} : { localGuard: conflict.localGuard }),
      ...(conflict.remoteGuard === undefined ? {} : { remoteGuard: conflict.remoteGuard }),
    };
  }
  return resolutions;
}

export function useCloudSync(
  userId: string | null,
  state: AppState,
  setState: Dispatch<SetStateAction<AppState>>,
  ready: boolean,
) {
  const [status, setStatus] = useState<CloudSyncStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [choices, setChoices] = useState<Record<string, 'local' | 'remote'>>({});
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [pendingChanges, setPendingChanges] = useState(false);
  const stateRef = useRef(state);
  const userIdRef = useRef(userId);
  const readyRef = useRef(ready);
  const conflictsRef = useRef(conflicts);
  const choicesRef = useRef(choices);
  const syncedStateRef = useRef<AppState | null>(null);
  const generationRef = useRef(0);
  const inFlightRef = useRef(false);
  const rerunRef = useRef(false);
  const pendingResolutionsRef = useRef<ConflictResolutions | null>(null);
  const requestSyncRef = useRef<(resolutions?: ConflictResolutions) => void>(() => {});

  stateRef.current = state;
  userIdRef.current = userId;
  readyRef.current = ready;
  conflictsRef.current = conflicts;
  choicesRef.current = choices;

  const requestSync = useCallback((resolutions?: ConflictResolutions) => {
    if (inFlightRef.current) {
      // Выбор пользователя в окне конфликтов нельзя терять, если в этот момент
      // уже идёт фоновая синхронизация: запомним его до следующего круга.
      if (resolutions) pendingResolutionsRef.current = resolutions;
      rerunRef.current = true;
      return;
    }

    inFlightRef.current = true;
    void (async () => {
      let nextResolutions = resolutions ?? {};
      let activeGeneration = generationRef.current;
      try {
        do {
          rerunRef.current = false;
          const currentUserId = userIdRef.current;
          if (!currentUserId || !readyRef.current) break;
          const generation = generationRef.current;
          activeGeneration = generation;
          setStatus('syncing');
          setError(null);
          const outcome = await syncAccountState(
            currentUserId,
            stateRef.current,
            nextResolutions,
          );
          nextResolutions = pendingResolutionsRef.current ?? {};
          pendingResolutionsRef.current = null;
          if (generation !== generationRef.current) continue;

          setConflicts(outcome.conflicts);
          const defaults: Record<string, 'local' | 'remote'> = {};
          for (const conflict of outcome.conflicts) defaults[conflict.key] = 'local';
          setChoices(defaults);
          setState((current) =>
            statesEqual(current, outcome.state) ? current : outcome.state,
          );
          if (outcome.conflicts.length > 0) {
            setStatus('conflict');
            setPendingChanges(true);
          } else {
            setStatus('synced');
            setLastSyncedAt(outcome.syncedAt);
            if (outcome.syncedAt !== null) saveLastSyncedAt(currentUserId, outcome.syncedAt);
            syncedStateRef.current = outcome.state;
            setPendingChanges(false);
          }
        } while (rerunRef.current);
      } catch (cause) {
        // Ошибка старого запроса не должна показываться уже другому пользователю.
        if (activeGeneration === generationRef.current) {
          const message = cause instanceof Error ? cause.message : String(cause);
          setError(message);
          setStatus('error');
          setPendingChanges(true);
        }
      } finally {
        inFlightRef.current = false;
        // Запрос, который пришёл во время синхронизации, мог потеряться при ошибке.
        if (rerunRef.current) {
          rerunRef.current = false;
          const queued = pendingResolutionsRef.current ?? undefined;
          pendingResolutionsRef.current = null;
          requestSyncRef.current(queued);
        }
      }
    })();
  }, [setState]);

  requestSyncRef.current = requestSync;

  useEffect(() => {
    generationRef.current += 1;
    pendingResolutionsRef.current = null;
    syncedStateRef.current = null;
    setStatus('idle');
    setError(null);
    setConflicts([]);
    setChoices({});
    setLastSyncedAt(userId ? loadLastSyncedAt(userId) : null);
    setPendingChanges(false);
  }, [userId]);

  useEffect(() => {
    if (!userId || !ready) return;
    if (!syncedStateRef.current || !statesEqual(state, syncedStateRef.current)) {
      setPendingChanges(true);
    }
    const timer = window.setTimeout(() => requestSyncRef.current(), 500);
    return () => window.clearTimeout(timer);
  }, [userId, ready, state]);

  useEffect(() => {
    if (!userId || !ready) return;
    const onResume = () => requestSyncRef.current();
    const onHidden = () => {
      if (document.visibilityState === 'hidden') requestSyncRef.current();
    };
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [userId, ready]);

  const chooseConflict = useCallback((key: string, side: 'local' | 'remote') => {
    setChoices((current) => ({ ...current, [key]: side }));
  }, []);

  const applyChoices = useCallback(() => {
    const currentConflicts = conflictsRef.current;
    const currentChoices = choicesRef.current;
    if (
      currentConflicts.length === 0 ||
      currentConflicts.some((conflict) => !currentChoices[conflict.key])
    ) {
      return;
    }
    const resolutions = toResolutions(
      currentConflicts,
      (conflict) => currentChoices[conflict.key] ?? 'local',
    );
    requestSync(resolutions);
  }, [requestSync]);

  const dismissConflicts = useCallback(() => {
    const currentConflicts = conflictsRef.current;
    setChoices({});
    if (currentConflicts.length === 0) return;
    requestSync(toResolutions(currentConflicts, () => 'local'));
  }, [requestSync]);

  return {
    status,
    error,
    conflicts,
    choices,
    lastSyncedAt,
    pendingChanges,
    retry: () => requestSync(),
    chooseConflict,
    applyChoices,
    dismissConflicts,
  };
}
