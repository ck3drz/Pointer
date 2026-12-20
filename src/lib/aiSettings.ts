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
}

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

function readPersistentSecrets(storage: StorageLike | undefined): Map<AiProviderId, string> {
  const result = new Map<AiProviderId, string>();
  const raw = safeGet(storage, AI_SECRETS_KEY);
  if (!raw) return result;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.secrets)) return result;
    for (const item of parsed.secrets) {
      if (!isRecord(item) || !isAiProviderId(item.provider) || typeof item.apiKey !== 'string') {
        continue;
      }
      const key = item.apiKey.trim();
      if (key) result.set(item.provider, key);
    }
  } catch {
    return result;
  }
  return result;
}

function writePersistentSecrets(
  storage: StorageLike | undefined,
  secrets: Map<AiProviderId, string>,
): void {
  if (!storage) return;
  if (secrets.size === 0) {
    safeRemove(storage, AI_SECRETS_KEY);
    return;
  }
  const payload = {
    version: 2,
    secrets: Array.from(secrets.entries()).map(([provider, apiKey]) => ({
      provider,
      apiKey,
    } satisfies LocalProviderSecret)),
  };
  safeSet(storage, AI_SECRETS_KEY, JSON.stringify(payload));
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
      const secrets = readPersistentSecrets(storage);
      secrets.set(provider, apiKey);
      writePersistentSecrets(storage, secrets);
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

  const persistent = readPersistentSecrets(target);
  const remember =
    input.remember === undefined
      ? existing
        ? Boolean(persistent.get(input.provider))
        : false
      : input.remember;
  const nextKey = typedKey || existingSecret;

  if (nextKey) {
    sessionSecrets.set(input.provider, nextKey);
    if (remember) persistent.set(input.provider, nextKey);
    else persistent.delete(input.provider);
  } else {
    sessionSecrets.delete(input.provider);
    persistent.delete(input.provider);
  }
  writePersistentSecrets(target, persistent);

  const now = new Date().toISOString();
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
  const persistent = readPersistentSecrets(target);
  persistent.delete(provider);
  writePersistentSecrets(target, persistent);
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
