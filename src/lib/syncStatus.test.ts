import { describe, expect, it } from 'vitest';
import {
  formatSyncMoment,
  formatSyncRelative,
  resolveCloudIndicator,
} from './syncStatus';

const now = new Date(2026, 11, 19, 14, 0, 0).getTime();
const todayAt = (hours: number, minutes: number) =>
  new Date(2026, 11, 19, hours, minutes, 0).getTime();

describe('syncStatus', () => {
  it('форматирует время последней синхронизации по-русски', () => {
    expect(formatSyncMoment(todayAt(13, 21), now)).toBe('сегодня в 13:21');
    expect(formatSyncMoment(new Date(2026, 11, 18, 13, 18).getTime(), now)).toBe(
      'вчера в 13:18',
    );
    expect(formatSyncMoment(new Date(2026, 11, 12, 9, 5).getTime(), now)).toBe(
      '12 декабря в 09:05',
    );
    expect(formatSyncMoment(new Date(2025, 11, 12, 9, 5).getTime(), now)).toBe(
      '12 декабря 2025 г. в 09:05',
    );
  });

  it('свежую синхронизацию называет «только что»', () => {
    expect(formatSyncRelative(now - 20_000, now)).toBe('только что');
    expect(formatSyncRelative(now - 10 * 60_000, now)).toBe('сегодня в 13:50');
  });

  it('в гостевом режиме не обещает синхронизацию', () => {
    const view = resolveCloudIndicator({
      signedIn: false,
      offline: false,
      status: 'idle',
      pendingChanges: false,
      lastSyncedAt: null,
      now,
    });
    expect(view.kind).toBe('guest');
    expect(view.label).toBe('Только на этом устройстве');
    expect(view.accessibleLabel).toContain('данные только на этом устройстве');
  });

  it('офлайн важнее состояния аккаунта и показывает локальное сохранение', () => {
    const view = resolveCloudIndicator({
      signedIn: true,
      offline: true,
      status: 'error',
      pendingChanges: true,
      lastSyncedAt: todayAt(13, 18),
      now,
    });
    expect(view.kind).toBe('offline');
    expect(view.label).toBe('Офлайн-режим');
    expect(view.accessibleLabel).toContain('Изменения сохраняются локально');
    expect(view.lastSyncText).toBe('сегодня в 13:18');
  });

  it('различает синхронизацию, успех, ожидание и ошибку', () => {
    const base = {
      signedIn: true,
      offline: false,
      pendingChanges: false,
      lastSyncedAt: null,
      now,
    };
    expect(resolveCloudIndicator({ ...base, status: 'syncing' }).kind).toBe('syncing');
    expect(resolveCloudIndicator({ ...base, status: 'syncing' }).label).toBe(
      'Синхронизация…',
    );

    const synced = resolveCloudIndicator({
      ...base,
      status: 'synced',
      lastSyncedAt: now - 10_000,
    });
    expect(synced.kind).toBe('synced');
    expect(synced.label).toBe('Синхронизировано · только что');
    expect(synced.accessibleLabel).toBe(
      'Статус синхронизации: синхронизировано. Последняя синхронизация только что',
    );

    const pending = resolveCloudIndicator({
      ...base,
      status: 'synced',
      pendingChanges: true,
      lastSyncedAt: todayAt(13, 21),
    });
    expect(pending.kind).toBe('pending');
    expect(pending.label).toBe('Ожидает отправки');
    expect(pending.accessibleLabel).toContain('неотправленные изменения');
    expect(pending.lastSyncText).toBe('сегодня в 13:21');

    const error = resolveCloudIndicator({ ...base, status: 'error' });
    expect(error.kind).toBe('error');
    expect(error.label).toBe('Не удалось синхронизировать изменения');
    expect(error.accessibleLabel).toBe(
      'Статус синхронизации: не удалось синхронизировать изменения. Изменения сохранены локально',
    );

    expect(resolveCloudIndicator({ ...base, status: 'conflict' }).kind).toBe('conflict');
  });

  it('после входа с сохранённым временем без новых правок показывает синхронизацию', () => {
    const view = resolveCloudIndicator({
      signedIn: true,
      offline: false,
      status: 'idle',
      pendingChanges: false,
      lastSyncedAt: todayAt(13, 21),
      now,
    });
    expect(view.kind).toBe('synced');
    expect(view.label).toBe('Синхронизировано · сегодня в 13:21');
  });
});
