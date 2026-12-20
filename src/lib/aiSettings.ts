import type { StorageLike } from './store';
import {
  DEFAULT_CUSTOM_BASE_URL,
  DEFAULT_PROVIDER_ID,
  chatEndpoint,
  getAiProvider,
  isAiProviderId,
  type AiProviderId,
} from './aiProviders';

export const AI_PREFERENCES_KEY = 'pointer/ai/v2/preferences';
export const AI_SECRETS_KEY = 'pointer/ai/v2/secrets';
const LEGACY_SETTINGS_KEY = 'pointer/ai/v1';
const LEGACY_OPENROUTER_KEY = 'coursewright/openrouter/v1';

const RETIRED_MODELS = new Set(['google/gemini-2.0-flash-exp:free']);

export interface AiPreferences {
  provider: AiProviderId;
  model: string;
  baseUrl?: string;
  updatedAt: string;
  lastCheckedAt?: string;
}

export interface LocalProviderSecret {
  provider: AiProviderId;
  apiKey: string;
  updatedAt: string;
}

interface SecretTombstone {
  provider: AiProviderId;
  deletedAt: string;
}

const EPOCH = '1970-01-01T00:00:00.000Z';

export interface AiPreferencesState {
  activeProvider: AiProviderId | null;
  profiles: AiPreferences[];
  migrationNotice: boolean;
}

export interface AiProviderProfileView extends AiPreferences {
  keyMasked: string;
  hasKey: boolean;
  remember: boolean;
  connected: boolean;
  isActive: boolean;
}

export interface ActiveAiConfig {
  provider: AiProviderId | null;
  model: string;
  baseUrl: string;
  apiKey: string;
  remember: boolean;
  profile: AiPreferences | null;
  connected: boolean;
}

export interface AiSettings {
  provider: AiProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  remember: boolean;
}

export interface SaveAiProfileInput {
  provider: AiProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  remember?: boolean;
  makeActive?: boolean;
  lastCheckedAt?: string;
}

const sessionSecrets = new Map<AiProviderId, string>();

function browserStorage(): StorageLike | undefined {
  return typeof window === 'undefined' ? undefined : window.localStorage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeGet(storage: StorageLike | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: StorageLike | undefined, key: string, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Хранилище может быть переполнено или запрещено; приложение продолжает работать.
  }
}

function safeRemove(storage: StorageLike | undefined, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Удалять нечего или хранилище недоступно.
  }
}

export function normalizeModel(provider: AiProviderId, model: string): string {
  const preset = getAiProvider(provider);
  const value = model.trim();
  if (!value || (provider === 'openrouter' && RETIRED_MODELS.has(value))) {
    return preset.defaultModel;
  }
  return value;
}

export function defaultAiSettings(providerId: AiProviderId = DEFAULT_PROVIDER_ID): AiSettings {
  const provider = getAiProvider(providerId);
  return {
    provider: provider.id,
    baseUrl: DEFAULT_CUSTOM_BASE_URL,
    apiKey: '',
    model: provider.defaultModel,
    remember: false,
  };
}

export function resolvedModel(profile: Pick<AiPreferences, 'provider' | 'model'>): string {
  return normalizeModel(profile.provider, profile.model);
}

export function maskApiKey(apiKey: string): string {
  const value = apiKey.trim();
  if (!value) return '';
  if (value.length <= 8) return '••••••••';
  const prefix = value.slice(0, Math.min(9, value.length - 4));
  return `${prefix}••••••••${value.slice(-4)}`;
}

function normalizeProfile(value: unknown): AiPreferences | null {
  if (!isRecord(value) || !isAiProviderId(value.provider)) return null;
  const provider = value.provider;
  const preset = getAiProvider(provider);
  const model = normalizeModel(provider, typeof value.model === 'string' ? value.model : '');
  if (provider === 'custom') {
    if (!model) return null;
  }
  const baseUrl =
    provider === 'custom' && typeof value.baseUrl === 'string' ? value.baseUrl.trim() : undefined;
  const updatedAt =
    typeof value.updatedAt === 'string' && value.updatedAt ? value.updatedAt : new Date().toISOString();
  const lastCheckedAt =
    typeof value.lastCheckedAt === 'string' && value.lastCheckedAt ? value.lastCheckedAt : undefined;
  return {
    provider,
    model: model || preset.defaultModel,
    ...(baseUrl ? { baseUrl } : {}),
    updatedAt,
    ...(lastCheckedAt ? { lastCheckedAt } : {}),
  };
}

function emptyPreferences(): AiPreferencesState {
  return { activeProvider: null, profiles: [], migrationNotice: false };
}

function parsePreferences(raw: string): AiPreferencesState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.profiles)) return null;
    const profiles: AiPreferences[] = [];
    const seen = new Set<AiProviderId>();
    for (const item of parsed.profiles) {
      const profile = normalizeProfile(item);
      if (!profile || seen.has(profile.provider)) continue;
      seen.add(profile.provider);
      profiles.push(profile);
    }
    const activeProvider =
      isAiProviderId(parsed.activeProvider) &&
      profiles.some((profile) => profile.provider === parsed.activeProvider)
        ? parsed.activeProvider
        : null;
    return {
      activeProvider,
      profiles,
      migrationNotice: parsed.migrationNotice === true,
    };
  } catch {
    return null;
  }
}

interface SecretStore {
  records: Map<AiProviderId, LocalProviderSecret>;
  deleted: Map<AiProviderId, string>;
}

function readSecretStore(storage: StorageLike | undefined): SecretStore {
  const store: SecretStore = { records: new Map(), deleted: new Map() };
  const raw = safeGet(storage, AI_SECRETS_KEY);
  if (!raw) return store;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return store;
    if (Array.isArray(parsed.secrets)) {
      for (const item of parsed.secrets) {
        if (!isRecord(item) || !isAiProviderId(item.provider) || typeof item.apiKey !== 'string') {
          continue;
        }
        const apiKey = item.apiKey.trim();
        if (!apiKey) continue;
        const updatedAt =
          typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : EPOCH;
        store.records.set(item.provider, { provider: item.provider, apiKey, updatedAt });
      }
    }
    if (Array.isArray(parsed.deleted)) {
      for (const item of parsed.deleted) {
        if (!isRecord(item) || !isAiProviderId(item.provider) || typeof item.deletedAt !== 'string') {
          continue;
        }
        store.deleted.set(item.provider, item.deletedAt);
      }
    }
  } catch {
    return store;
  }
  return store;
}

function writeSecretStore(storage: StorageLike | undefined, store: SecretStore): void {
  if (!storage) return;
  if (store.records.size === 0 && store.deleted.size === 0) {
    safeRemove(storage, AI_SECRETS_KEY);
    return;
  }
  const payload = {
    version: 2,
    secrets: Array.from(store.records.values()),
    deleted: Array.from(store.deleted.entries()).map(([provider, deletedAt]) => ({
      provider,
      deletedAt,
    } satisfies SecretTombstone)),
  };
  safeSet(storage, AI_SECRETS_KEY, JSON.stringify(payload));
}

function readPersistentSecrets(storage: StorageLike | undefined): Map<AiProviderId, string> {
  const result = new Map<AiProviderId, string>();
  for (const [provider, record] of readSecretStore(storage).records) {
    result.set(provider, record.apiKey);
  }
  return result;
}

function rememberPersistentSecret(
  store: SecretStore,
  provider: AiProviderId,
  apiKey: string,
  now: string,
): void {
  store.records.set(provider, { provider, apiKey, updatedAt: now });
  store.deleted.delete(provider);
}

function forgetPersistentSecret(store: SecretStore, provider: AiProviderId, now: string): void {
  if (store.records.delete(provider)) store.deleted.set(provider, now);
}

function writePreferencesState(storage: StorageLike | undefined, state: AiPreferencesState): void {
  if (!storage) return;
  const payload = {
    version: 2,
    activeProvider: state.activeProvider,
    profiles: state.profiles.map((profile) => ({
      provider: profile.provider,
      model: profile.model,
      ...(profile.baseUrl ? { baseUrl: profile.baseUrl } : {}),
      updatedAt: profile.updatedAt,
      ...(profile.lastCheckedAt ? { lastCheckedAt: profile.lastCheckedAt } : {}),
    })),
    migrationNotice: state.migrationNotice,
  };
  safeSet(storage, AI_PREFERENCES_KEY, JSON.stringify(payload));
}

function migrateLegacyPreferences(storage: StorageLike): AiPreferencesState | null {
  const rawV1 = safeGet(storage, LEGACY_SETTINGS_KEY);
  const rawOpenRouter = rawV1 === null ? safeGet(storage, LEGACY_OPENROUTER_KEY) : null;
  const raw = rawV1 ?? rawOpenRouter;
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;

  const provider: AiProviderId =
    rawV1 === null
      ? 'openrouter'
      : isAiProviderId(parsed.provider)
        ? parsed.provider
        : 'openrouter';
  const model = normalizeModel(provider, typeof parsed.model === 'string' ? parsed.model : '');
  const baseUrl =
    provider === 'custom' && typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
      ? parsed.baseUrl.trim()
      : undefined;
  const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
  const remember = parsed.remember === true;
  const now = new Date().toISOString();

  const profile: AiPreferences = {
    provider,
    model,
    ...(baseUrl ? { baseUrl } : {}),
    updatedAt: now,
  };
  const state: AiPreferencesState = {
    activeProvider: provider,
    profiles: [profile],
    migrationNotice: true,
  };
  writePreferencesState(storage, state);

  if (apiKey) {
    sessionSecrets.set(provider, apiKey);
    if (remember) {
      const store = readSecretStore(storage);
      rememberPersistentSecret(store, provider, apiKey, now);
      writeSecretStore(storage, store);
    }
  }
  return state;
}

export function loadPreferencesState(storage?: StorageLike): AiPreferencesState {
  const target = storage ?? browserStorage();
  if (!target) return emptyPreferences();
  const raw = safeGet(target, AI_PREFERENCES_KEY);
  if (raw !== null) {
    const parsed = parsePreferences(raw);
    return parsed ?? emptyPreferences();
  }
  return migrateLegacyPreferences(target) ?? emptyPreferences();
}

export function dismissMigrationNotice(storage?: StorageLike): void {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  if (!state.migrationNotice) return;
  writePreferencesState(target, { ...state, migrationNotice: false });
}

export function clearLegacyAiSettings(storage?: StorageLike): void {
  const target = storage ?? browserStorage();
  safeRemove(target, LEGACY_SETTINGS_KEY);
  safeRemove(target, LEGACY_OPENROUTER_KEY);
}

export function clearAiSessionSecrets(): void {
  sessionSecrets.clear();
}

function getSecret(provider: AiProviderId, storage: StorageLike | undefined): string {
  if (sessionSecrets.has(provider)) return sessionSecrets.get(provider) ?? '';
  return readPersistentSecrets(storage).get(provider) ?? '';
}

function isProfileConnected(
  profile: AiPreferences,
  apiKey: string,
): boolean {
  const preset = getAiProvider(profile.provider);
  const model = normalizeModel(profile.provider, profile.model);
  if (!model) return false;
  if (!chatEndpoint(profile.provider, profile.baseUrl ?? '')) return false;
  return !preset.requiresKey || Boolean(apiKey.trim());
}

export function saveAiProviderProfile(
  input: SaveAiProfileInput,
  storage?: StorageLike,
): AiPreferencesState {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  const preset = getAiProvider(input.provider);
  const model = normalizeModel(input.provider, input.model);
  if (!model) throw new Error('Укажите идентификатор модели.');
  const baseUrl = input.provider === 'custom' ? (input.baseUrl ?? '').trim() : undefined;
  if (input.provider === 'custom' && !chatEndpoint('custom', baseUrl ?? '')) {
    throw new Error('Укажите Base URL сервера с OpenAI-совместимым API.');
  }

  const existing = state.profiles.find((profile) => profile.provider === input.provider);
  const existingSecret = existing ? getSecret(input.provider, target) : '';
  const typedKey = (input.apiKey ?? '').trim();
  if (preset.requiresKey && !typedKey && !existingSecret) {
    throw new Error(`Введите API-ключ ${preset.label}.`);
  }

  const now = new Date().toISOString();
  const secretStore = readSecretStore(target);
  const remember =
    input.remember === undefined
      ? existing
        ? secretStore.records.has(input.provider)
        : false
      : input.remember;
  const nextKey = typedKey || existingSecret;

  if (nextKey) {
    sessionSecrets.set(input.provider, nextKey);
    if (remember) rememberPersistentSecret(secretStore, input.provider, nextKey, now);
    else forgetPersistentSecret(secretStore, input.provider, now);
  } else {
    sessionSecrets.delete(input.provider);
    forgetPersistentSecret(secretStore, input.provider, now);
  }
  writeSecretStore(target, secretStore);
  const configChanged =
    !existing ||
    existing.model !== model ||
    (existing.baseUrl ?? '') !== (baseUrl ?? '') ||
    Boolean(typedKey);
  const checkedAt = input.lastCheckedAt ?? (configChanged ? undefined : existing?.lastCheckedAt);
  const profile: AiPreferences = {
    provider: input.provider,
    model,
    ...(baseUrl ? { baseUrl } : {}),
    updatedAt: now,
    ...(checkedAt ? { lastCheckedAt: checkedAt } : {}),
  };
  const profiles = existing
    ? state.profiles.map((item) => (item.provider === input.provider ? profile : item))
    : [...state.profiles, profile];
  const activeProvider =
    input.makeActive === false ? state.activeProvider : input.provider;
  const next: AiPreferencesState = {
    activeProvider,
    profiles,
    migrationNotice: state.migrationNotice,
  };
  writePreferencesState(target, next);
  return next;
}

export function setActiveAiProvider(
  provider: AiProviderId,
  storage?: StorageLike,
): AiPreferencesState {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  if (!state.profiles.some((profile) => profile.provider === provider)) return state;
  const next = { ...state, activeProvider: provider };
  writePreferencesState(target, next);
  return next;
}

export function deleteAiProviderProfile(
  provider: AiProviderId,
  storage?: StorageLike,
): AiPreferencesState {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  const profiles = state.profiles.filter((profile) => profile.provider !== provider);
  const activeProvider =
    state.activeProvider === provider
      ? (profiles[0]?.provider ?? null)
      : state.activeProvider;
  const next: AiPreferencesState = {
    activeProvider,
    profiles,
    migrationNotice: state.migrationNotice,
  };
  sessionSecrets.delete(provider);
  const secretStore = readSecretStore(target);
  forgetPersistentSecret(secretStore, provider, new Date().toISOString());
  writeSecretStore(target, secretStore);
  writePreferencesState(target, next);
  clearLegacyAiSettings(target);
  return next;
}

export function markAiProfileChecked(
  provider: AiProviderId,
  checkedAt: string = new Date().toISOString(),
  storage?: StorageLike,
): AiPreferencesState {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  if (!state.profiles.some((profile) => profile.provider === provider)) return state;
  const next: AiPreferencesState = {
    ...state,
    profiles: state.profiles.map((profile) =>
      profile.provider === provider ? { ...profile, lastCheckedAt: checkedAt, updatedAt: checkedAt } : profile,
    ),
  };
  writePreferencesState(target, next);
  clearLegacyAiSettings(target);
  return next;
}

export function getActiveAiConfig(storage?: StorageLike): ActiveAiConfig {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  const profile =
    state.activeProvider === null
      ? undefined
      : state.profiles.find((item) => item.provider === state.activeProvider);
  if (!profile) {
    return {
      provider: null,
      model: '',
      baseUrl: '',
      apiKey: '',
      remember: false,
      profile: null,
      connected: false,
    };
  }
  const model = normalizeModel(profile.provider, profile.model);
  const baseUrl = profile.provider === 'custom' ? (profile.baseUrl ?? '') : '';
  const apiKey = getSecret(profile.provider, target);
  const persistent = readPersistentSecrets(target);
  const remember = persistent.has(profile.provider) && Boolean(persistent.get(profile.provider));
  return {
    provider: profile.provider,
    model,
    baseUrl,
    apiKey,
    remember,
    profile,
    connected: isProfileConnected({ ...profile, model }, apiKey),
  };
}

export function listAiProfiles(storage?: StorageLike): AiProviderProfileView[] {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  const persistent = readPersistentSecrets(target);
  return state.profiles.map((profile) => {
    const apiKey = getSecret(profile.provider, target);
    return {
      ...profile,
      keyMasked: maskApiKey(apiKey),
      hasKey: Boolean(apiKey.trim()),
      remember: persistent.has(profile.provider) && Boolean(persistent.get(profile.provider)),
      connected: isProfileConnected(profile, apiKey),
      isActive: state.activeProvider === profile.provider,
    };
  });
}

export function getAiProfileView(
  provider: AiProviderId,
  storage?: StorageLike,
): AiProviderProfileView | undefined {
  return listAiProfiles(storage).find((profile) => profile.provider === provider);
}

export function getAiProviderSecret(
  provider: AiProviderId,
  storage?: StorageLike,
): string {
  return getSecret(provider, storage);
}

/** Сбрасывает локальные AI-настройки при входе в другой аккаунт, чтобы не смешать ключи владельцев. */
export function resetAiSettingsForAccountSwitch(storage?: StorageLike): void {
  const target = storage ?? browserStorage();
  sessionSecrets.clear();
  safeRemove(target, AI_PREFERENCES_KEY);
  safeRemove(target, AI_SECRETS_KEY);
  safeRemove(target, LEGACY_SETTINGS_KEY);
  safeRemove(target, LEGACY_OPENROUTER_KEY);
}

export interface AiSecretSyncEntry {
  provider: AiProviderId;
  /** null — ключ удалён на одном из устройств; запись нужна, чтобы удаление не отменилось. */
  apiKey: string | null;
  updatedAt: string;
}

export interface AiSettingsSyncSnapshot {
  profiles: AiPreferences[];
  activeProvider: AiProviderId | null;
  secrets: AiSecretSyncEntry[];
}

export function parseAiSyncSnapshot(value: unknown): AiSettingsSyncSnapshot | null {
  if (!isRecord(value) || !Array.isArray(value.profiles)) return null;
  const profiles: AiPreferences[] = [];
  const seen = new Set<AiProviderId>();
  for (const raw of value.profiles) {
    const profile = normalizeProfile(raw);
    if (!profile || seen.has(profile.provider)) continue;
    seen.add(profile.provider);
    profiles.push(profile);
  }
  const activeProvider =
    isAiProviderId(value.activeProvider) &&
    profiles.some((profile) => profile.provider === value.activeProvider)
      ? value.activeProvider
      : null;
  const secrets: AiSecretSyncEntry[] = [];
  if (Array.isArray(value.secrets)) {
    const seenSecrets = new Set<AiProviderId>();
    for (const raw of value.secrets) {
      if (
        !isRecord(raw) ||
        !isAiProviderId(raw.provider) ||
        seenSecrets.has(raw.provider) ||
        (raw.apiKey !== null && typeof raw.apiKey !== 'string') ||
        typeof raw.updatedAt !== 'string'
      ) {
        continue;
      }
      const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
      seenSecrets.add(raw.provider);
      secrets.push({
        provider: raw.provider,
        apiKey: apiKey || null,
        updatedAt: raw.updatedAt || EPOCH,
      });
    }
  }
  return { profiles, activeProvider, secrets };
}

export function exportAiSyncSnapshot(storage?: StorageLike): AiSettingsSyncSnapshot {
  const target = storage ?? browserStorage();
  const state = loadPreferencesState(target);
  const store = readSecretStore(target);
  const secrets: AiSecretSyncEntry[] = [];
  const providers = new Set([...store.records.keys(), ...store.deleted.keys()]);
  for (const provider of providers) {
    const record = store.records.get(provider);
    const deletedAt = store.deleted.get(provider);
    if (record && (!deletedAt || record.updatedAt >= deletedAt)) {
      secrets.push({ provider, apiKey: record.apiKey, updatedAt: record.updatedAt });
    } else if (deletedAt) {
      secrets.push({ provider, apiKey: null, updatedAt: deletedAt });
    }
  }
  return { profiles: state.profiles, activeProvider: state.activeProvider, secrets };
}

export function applyAiSyncSnapshot(
  snapshot: AiSettingsSyncSnapshot,
  storage?: StorageLike,
): void {
  const target = storage ?? browserStorage();
  if (!target) return;
  const localState = loadPreferencesState(target);
  const activeProvider =
    snapshot.activeProvider &&
    snapshot.profiles.some((profile) => profile.provider === snapshot.activeProvider)
      ? snapshot.activeProvider
      : null;
  writePreferencesState(target, {
    activeProvider,
    profiles: snapshot.profiles,
    migrationNotice: localState.migrationNotice,
  });

  const store: SecretStore = { records: new Map(), deleted: new Map() };
  for (const entry of snapshot.secrets) {
    if (entry.apiKey) {
      store.records.set(entry.provider, {
        provider: entry.provider,
        apiKey: entry.apiKey,
        updatedAt: entry.updatedAt,
      });
      sessionSecrets.set(entry.provider, entry.apiKey);
    } else {
      store.deleted.set(entry.provider, entry.updatedAt);
      sessionSecrets.delete(entry.provider);
    }
  }
  writeSecretStore(target, store);
}
