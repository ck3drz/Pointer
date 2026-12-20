import {
  applyAiSyncSnapshot,
  exportAiSyncSnapshot,
  parseAiSyncSnapshot,
  resetAiSettingsForAccountSwitch,
  type AiPreferences,
  type AiSecretSyncEntry,
  type AiSettingsSyncSnapshot,
} from './aiSettings';
import { loadSupabase } from './supabase';

export const AI_SETTINGS_CHANGED_EVENT = 'pointer:ai-settings-changed';
export const AI_SETTINGS_UPDATED_EVENT = 'pointer:ai-settings-updated';
const AI_SYNC_OWNER_KEY = 'pointer/ai/v2/sync-owner';

function readOwner(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(AI_SYNC_OWNER_KEY);
  } catch {
    return null;
  }
}

function writeOwner(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AI_SYNC_OWNER_KEY, userId);
  } catch {
    // Если localStorage недоступен, синхронизация всё равно продолжает работать в памяти.
  }
}

function timestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Объединяет настройки двух устройств: профили и ключи выбираются по времени изменения. */
export function mergeAiSnapshots(
  local: AiSettingsSyncSnapshot,
  remote: AiSettingsSyncSnapshot,
): AiSettingsSyncSnapshot {
  const profiles = new Map<string, AiPreferences>();
  for (const profile of [...local.profiles, ...remote.profiles]) {
    const existing = profiles.get(profile.provider);
    if (!existing || timestamp(profile.updatedAt) > timestamp(existing.updatedAt)) {
      profiles.set(profile.provider, profile);
    }
  }
  const sortedProfiles = [...profiles.values()].sort((left, right) =>
    left.provider.localeCompare(right.provider),
  );

  const secrets = new Map<string, AiSecretSyncEntry>();
  for (const entry of [...local.secrets, ...remote.secrets]) {
    const existing = secrets.get(entry.provider);
    if (!existing || timestamp(entry.updatedAt) > timestamp(existing.updatedAt)) {
      secrets.set(entry.provider, entry);
    }
  }
  const sortedSecrets = [...secrets.values()].sort((left, right) =>
    left.provider.localeCompare(right.provider),
  );

  const activeProvider =
    local.activeProvider && profiles.has(local.activeProvider)
      ? local.activeProvider
      : remote.activeProvider && profiles.has(remote.activeProvider)
        ? remote.activeProvider
        : (sortedProfiles[0]?.provider ?? null);

  return { profiles: sortedProfiles, activeProvider, secrets: sortedSecrets };
}

function snapshotForCompare(snapshot: AiSettingsSyncSnapshot): string {
  return JSON.stringify(mergeAiSnapshots(snapshot, snapshot));
}

function syncErrorMessage(error: { message?: string; code?: string }): Error {
  if (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.message?.includes('ai_settings')
  ) {
    return new Error(
      'Схема Supabase устарела для синхронизации AI-ключей. Запустите обновлённый файл supabase/schema.sql в SQL Editor.',
    );
  }
  if (error.code === '42501') {
    return new Error('Supabase отклонил доступ к ключам AI. Проверьте владельческие RLS-политики в supabase/schema.sql.');
  }
  return new Error(error.message || 'Неизвестная ошибка Supabase.');
}

export async function syncAiSettings(userId: string): Promise<AiSettingsSyncSnapshot | null> {
  const client = await loadSupabase();
  if (!client) return null;

  const { data, error } = await client
    .from('ai_settings')
    .select('user_id,settings,updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw syncErrorMessage(error);

  let remote: AiSettingsSyncSnapshot = { profiles: [], activeProvider: null, secrets: [] };
  if (data?.settings !== null && data?.settings !== undefined) {
    const parsed = parseAiSyncSnapshot(data.settings);
    if (!parsed) throw new Error('В облаке найден повреждённый блок настроек AI. Синхронизация остановлена.');
    remote = parsed;
  }

  const owner = readOwner();
  if (owner && owner !== userId) resetAiSettingsForAccountSwitch();

  const local = exportAiSyncSnapshot();
  const merged = mergeAiSnapshots(local, remote);
  applyAiSyncSnapshot(merged);

  if (snapshotForCompare(remote) !== snapshotForCompare(merged)) {
    const { error: writeError } = await client
      .from('ai_settings')
      .upsert({ user_id: userId, settings: merged }, { onConflict: 'user_id' });
    if (writeError) throw syncErrorMessage(writeError);
  }
  writeOwner(userId);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AI_SETTINGS_UPDATED_EVENT));
  }
  return merged;
}

export function notifyAiSettingsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AI_SETTINGS_CHANGED_EVENT));
  }
}
