// @vitest-environment jsdom
import { createElement, useState } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppState } from '../types';
import { syncAccountState } from './cloudSync';
import { useCloudSync } from './useCloudSync';

vi.mock('./cloudSync', () => ({
  syncAccountState: vi.fn(),
}));

const mockedSync = vi.mocked(syncAccountState);

function emptyState(): AppState {
  return { courses: [], progress: {}, schedule: {} };
}

let latest: ReturnType<typeof useCloudSync>;

function Probe({ userId, ready }: { userId: string | null; ready: boolean }) {
  const [state, setState] = useState<AppState>(emptyState);
  latest = useCloudSync(userId, state, setState, ready);
  return null;
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('useCloudSync', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    window.localStorage.clear();
    mockedSync.mockReset();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('не показывает ошибку старого аккаунта и перезапускает синхронизацию', async () => {
    let rejectA: (error: Error) => void = () => {};
    let resolveB: (value: Awaited<ReturnType<typeof syncAccountState>>) => void = () => {};
    const pendingA = new Promise<Awaited<ReturnType<typeof syncAccountState>>>((_, reject) => {
      rejectA = reject;
    });
    const pendingB = new Promise<Awaited<ReturnType<typeof syncAccountState>>>((resolve) => {
      resolveB = resolve;
    });

    mockedSync.mockImplementation((userId) => (userId === 'user-a' ? pendingA : pendingB));

    await act(async () => {
      root.render(createElement(Probe, { userId: 'user-a', ready: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
      await flush();
    });
    expect(mockedSync).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.render(createElement(Probe, { userId: 'user-b', ready: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
      await flush();
    });
    expect(mockedSync).toHaveBeenCalledTimes(1);
    expect(latest.status).toBe('idle');

    await act(async () => {
      rejectA(new Error('ошибка прошлого аккаунта'));
      await flush();
    });

    expect(latest.error).toBeNull();
    expect(latest.status).toBe('syncing');
    expect(mockedSync).toHaveBeenCalledTimes(2);
    expect(mockedSync).toHaveBeenLastCalledWith('user-b', expect.anything(), {});

    await act(async () => {
      resolveB({ state: emptyState(), conflicts: [], syncedAt: 123 });
      await flush();
    });
    expect(latest.status).toBe('synced');
    expect(latest.lastSyncedAt).toBe(123);
    expect(latest.pendingChanges).toBe(false);
    expect(latest.error).toBeNull();
    expect(window.localStorage.getItem('pointer/sync/last/user-b')).toBe('123');
  });

  it('не теряет выбор конфликтов, сделанный во время синхронизации', async () => {
    const conflict = {
      key: 'progress',
      kind: 'progress' as const,
      courseId: 'course-1',
      lessonKey: '0.0',
      field: 'note',
      local: 'Моя заметка',
      remote: 'Заметка из облака',
    };
    let resolveSecond: (value: Awaited<ReturnType<typeof syncAccountState>>) => void = () => {};
    const pendingSecond = new Promise<Awaited<ReturnType<typeof syncAccountState>>>((resolve) => {
      resolveSecond = resolve;
    });

    mockedSync
      .mockResolvedValueOnce({ state: emptyState(), conflicts: [conflict], syncedAt: 100 })
      .mockImplementationOnce(() => pendingSecond)
      .mockResolvedValueOnce({ state: emptyState(), conflicts: [], syncedAt: 200 });

    await act(async () => {
      root.render(createElement(Probe, { userId: 'user-a', ready: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
      await flush();
    });
    expect(latest.status).toBe('conflict');
    expect(latest.pendingChanges).toBe(true);
    expect(latest.choices[conflict.key]).toBe('local');

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await flush();
    });
    expect(mockedSync).toHaveBeenCalledTimes(2);

    await act(async () => {
      latest.applyChoices();
      await flush();
    });
    expect(mockedSync).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveSecond({ state: emptyState(), conflicts: [conflict], syncedAt: 150 });
      await flush();
    });

    expect(mockedSync).toHaveBeenCalledTimes(3);
    expect(mockedSync.mock.calls[2][2]).toEqual({
      [conflict.key]: {
        side: 'local',
        local: conflict.local,
        remote: conflict.remote,
      },
    });
    expect(latest.status).toBe('synced');
    expect(latest.pendingChanges).toBe(false);
    expect(latest.conflicts).toEqual([]);
  });

  it('показывает ошибку текущего аккаунта', async () => {
    mockedSync.mockRejectedValue(new Error('нет сети'));

    await act(async () => {
      root.render(createElement(Probe, { userId: 'user-a', ready: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
      await flush();
    });

    expect(latest.status).toBe('error');
    expect(latest.error).toBe('нет сети');
    expect(latest.pendingChanges).toBe(true);
  });

  it('отмечает неотправленные изменения до синхронизации и снимает отметку после успеха', async () => {
    let resolve: (value: Awaited<ReturnType<typeof syncAccountState>>) => void = () => {};
    const pending = new Promise<Awaited<ReturnType<typeof syncAccountState>>>((done) => {
      resolve = done;
    });
    mockedSync.mockImplementation(() => pending);

    await act(async () => {
      root.render(createElement(Probe, { userId: 'user-a', ready: true }));
    });
    expect(latest.pendingChanges).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(500);
      await flush();
    });
    expect(latest.status).toBe('syncing');
    expect(latest.pendingChanges).toBe(true);

    await act(async () => {
      resolve({ state: emptyState(), conflicts: [], syncedAt: 500 });
      await flush();
    });
    expect(latest.status).toBe('synced');
    expect(latest.pendingChanges).toBe(false);
  });
});
