import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AI_PROVIDERS,
  DEFAULT_CUSTOM_BASE_URL,
  DEFAULT_PROVIDER_ID,
  chatEndpoint,
  getAiProvider,
  type AiProviderId,
} from '../lib/aiProviders';
import { checkConnection } from '../lib/aiApi';
import { formatConnectionResult, type FriendlyConnectionResult } from '../lib/aiConnection';
import {
  clearLegacyAiSettings,
  deleteAiProviderProfile,
  dismissMigrationNotice,
  getActiveAiConfig,
  getAiProviderSecret,
  listAiProfiles,
  loadPreferencesState,
  markAiProfileChecked,
  saveAiProviderProfile,
  setActiveAiProvider,
  type AiProviderProfileView,
} from '../lib/aiSettings';
import { useOnline } from '../lib/useOnline';
import { AI_SETTINGS_UPDATED_EVENT, notifyAiSettingsChanged } from '../lib/aiSync';
import { hashPathWithAction, safeReturnTo } from '../lib/routes';
import { CheckIcon, CloseIcon, SparkIcon, TrashIcon, WarningIcon } from './Icons';

type EditorState = { mode: 'add' } | { mode: 'edit'; provider: AiProviderId };

interface FormError {
  field?: 'apiKey' | 'model' | 'baseUrl';
  message: string;
}

const FORM_CHECK_KEY = '__form__';

function formatCheckedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return `сегодня в ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `вчера в ${time}`;
  return `${date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} в ${time}`;
}

function ConnectionResultView({ result }: { result: FriendlyConnectionResult }) {
  return (
    <div
      role="status"
      className={[
        'mt-3 rounded-lg border px-3 py-2 text-xs leading-relaxed',
        result.ok
          ? 'border-accent/30 bg-accent-soft/50 text-ink'
          : 'border-danger/30 bg-danger/5 text-danger',
      ].join(' ')}
    >
      <p className="font-medium">{result.title}</p>
      <p className="mt-0.5">{result.message}</p>
    </div>
  );
}

export function AiProvidersSection({
  returnTo,
  action,
  syncStatus = 'idle',
  syncError = null,
  onSync,
  signedIn = false,
}: {
  returnTo?: string;
  action?: string;
  syncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  syncError?: string | null;
  onSync?: () => void;
  signedIn?: boolean;
}) {
  const online = useOnline();
  const [version, setVersion] = useState(0);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AiProviderId | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [checkResults, setCheckResults] = useState<Record<string, FriendlyConnectionResult>>({});
  const [savedMessage, setSavedMessage] = useState('');

  const [formProvider, setFormProvider] = useState<AiProviderId>(DEFAULT_PROVIDER_ID);
  const [formApiKey, setFormApiKey] = useState('');
  const [formModel, setFormModel] = useState(getAiProvider(DEFAULT_PROVIDER_ID).defaultModel);
  const [formBaseUrl, setFormBaseUrl] = useState(DEFAULT_CUSTOM_BASE_URL);
  const [formRemember, setFormRemember] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [formError, setFormError] = useState<FormError | null>(null);
  const [formResult, setFormResult] = useState<FriendlyConnectionResult | null>(null);
  const [formCheckedAt, setFormCheckedAt] = useState<string | null>(null);

  const refresh = () => setVersion((value) => value + 1);
  const prefsState = useMemo(() => loadPreferencesState(), [version]);
  const profiles = useMemo(() => listAiProfiles(), [version]);
  const active = useMemo(() => getActiveAiConfig(), [version]);
  const activeView = active.provider
    ? profiles.find((profile) => profile.provider === active.provider)
    : undefined;
  const preset = getAiProvider(formProvider);
  const editingView =
    editor?.mode === 'edit'
      ? profiles.find((profile) => profile.provider === editor.provider)
      : undefined;

  useEffect(() => {
    const onUpdated = () => setVersion((value) => value + 1);
    window.addEventListener(AI_SETTINGS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(AI_SETTINGS_UPDATED_EVENT, onUpdated);
  }, []);

  useEffect(() => {
    if (!pendingDelete) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setPendingDelete(null);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete]);

  function resetForm(provider: AiProviderId, existing?: AiProviderProfileView, remember = false) {
    const providerPreset = getAiProvider(provider);
    setFormProvider(provider);
    setFormApiKey('');
    setFormModel(existing?.model ?? providerPreset.defaultModel);
    setFormBaseUrl(existing?.baseUrl ?? DEFAULT_CUSTOM_BASE_URL);
    setFormRemember(existing?.remember ?? remember);
    setShowKey(false);
    setFormError(null);
    setFormResult(null);
    setFormCheckedAt(null);
    setSavedMessage('');
  }

  function openAdd() {
    const unused = AI_PROVIDERS.find(
      (provider) => !profiles.some((profile) => profile.provider === provider.id),
    );
    resetForm(unused?.id ?? DEFAULT_PROVIDER_ID);
    setEditor({ mode: 'add' });
  }

  function openEdit(provider: AiProviderId) {
    const existing = profiles.find((profile) => profile.provider === provider);
    resetForm(provider, existing);
    setEditor({ mode: 'edit', provider });
  }

  function clearFeedback() {
    setFormError(null);
    setFormResult(null);
    setFormCheckedAt(null);
    setSavedMessage('');
  }

  function changeProvider(providerId: AiProviderId) {
    resetForm(providerId);
  }

  function validateForm(): FormError | null {
    const typedKey = formApiKey.trim();
    const existingKey = editor?.mode === 'edit' && Boolean(editingView?.hasKey);
    if (preset.requiresKey && !typedKey && !existingKey) {
      return { field: 'apiKey', message: `Введите API-ключ ${preset.label}.` };
    }
    if (!formModel.trim()) {
      return { field: 'model', message: 'Укажите идентификатор модели.' };
    }
    if (preset.id === 'custom' && !chatEndpoint('custom', formBaseUrl)) {
      return { field: 'baseUrl', message: 'Укажите Base URL сервера с OpenAI-совместимым API.' };
    }
    return null;
  }

  async function runConnectionCheck(
    providerId: AiProviderId,
    model: string,
    baseUrl: string,
    apiKey: string,
  ): Promise<FriendlyConnectionResult> {
    if (!online) {
      return {
        ok: false,
        code: 'network',
        title: 'Не удалось проверить подключение',
        message: 'Проверьте интернет и повторите попытку.',
      };
    }
    const result = await checkConnection(
      { provider: providerId, baseUrl, apiKey },
      { model },
    );
    return formatConnectionResult(result);
  }

  async function handleFormCheck() {
    if (checking) return;
    const error = validateForm();
    if (error) {
      setFormError(error);
      return;
    }
    const apiKey =
      formApiKey.trim() ||
      (editor?.mode === 'edit' ? getAiProviderSecret(formProvider) : '');
    setFormError(null);
    setFormResult(null);
    setChecking(FORM_CHECK_KEY);
    const result = await runConnectionCheck(formProvider, formModel.trim(), formBaseUrl, apiKey);
    setChecking(null);
    setFormResult(result);
    if (result.ok) {
      const checkedAt = new Date().toISOString();
      setFormCheckedAt(checkedAt);
      clearLegacyAiSettings();
      if (editor?.mode === 'edit') {
        markAiProfileChecked(formProvider, checkedAt);
        notifyAiSettingsChanged();
        refresh();
      }
    }
  }

  function handleFormSave(event: FormEvent) {
    event.preventDefault();
    const error = validateForm();
    if (error) {
      setFormError(error);
      return;
    }
    try {
      saveAiProviderProfile({
        provider: formProvider,
        model: formModel,
        apiKey: formApiKey,
        baseUrl: formBaseUrl,
        remember: formRemember,
        makeActive: true,
        ...(formCheckedAt ? { lastCheckedAt: formCheckedAt } : {}),
      });
    } catch (cause) {
      setFormError({
        message: cause instanceof Error ? cause.message : 'Не удалось сохранить настройки.',
      });
      return;
    }
    setEditor(null);
    setFormApiKey('');
    setShowKey(false);
    setFormResult(null);
    setFormCheckedAt(null);
    setSavedMessage('Настройки сохранены.');
    notifyAiSettingsChanged();
    refresh();
    const destination = safeReturnTo(returnTo);
    if (destination) {
      window.location.hash = hashPathWithAction(destination, action);
    }
  }

  async function handleProfileCheck(providerId: AiProviderId) {
    if (checking) return;
    const profile = profiles.find((item) => item.provider === providerId);
    if (!profile) return;
    const providerPreset = getAiProvider(providerId);
    const apiKey = getAiProviderSecret(providerId);
    if (providerPreset.requiresKey && !apiKey.trim()) {
      setCheckResults((current) => ({
        ...current,
        [providerId]: {
          ok: false,
          code: 'auth',
          title: 'Введите API-ключ',
          message: 'Сохраните ключ в профиле и повторите проверку.',
        },
      }));
      return;
    }
    setChecking(providerId);
    const result = await runConnectionCheck(
      providerId,
      profile.model,
      profile.provider === 'custom' ? profile.baseUrl ?? '' : '',
      apiKey,
    );
    setChecking(null);
    setCheckResults((current) => ({ ...current, [providerId]: result }));
    if (result.ok) {
      markAiProfileChecked(providerId);
      clearLegacyAiSettings();
      notifyAiSettingsChanged();
      refresh();
    }
  }

  function handleDeleteConfirm() {
    if (!pendingDelete) return;
    deleteAiProviderProfile(pendingDelete);
    notifyAiSettingsChanged();
    if (editor?.mode === 'edit' && editor.provider === pendingDelete) setEditor(null);
    setPendingDelete(null);
    setCheckResults((current) => {
      const next = { ...current };
      delete next[pendingDelete];
      return next;
    });
    refresh();
  }

  const removePreset = pendingDelete ? getAiProvider(pendingDelete) : null;
  const description =
    'Подключите свой AI-провайдер для генерации курсов, материалов уроков и общения с ассистентом.';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl tracking-tight">AI-провайдеры</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>
      </div>

      <section
        aria-label="Синхронизация AI-ключей"
        className="rounded-xl border border-line bg-surface p-4 text-xs leading-relaxed text-muted"
      >
        {signedIn ? (
          <>
            <p>
              Ключи с галочкой «Запомнить» сохраняются в вашем аккаунте и синхронизируются между
              устройствами. Запросы к провайдеру по-прежнему идут напрямую из браузера.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span aria-live="polite">
                {syncStatus === 'syncing' && 'Синхронизируем ключи…'}
                {syncStatus === 'synced' && 'Ключи синхронизированы.'}
                {syncStatus === 'idle' && 'Синхронизация ключей начнётся автоматически.'}
                {syncStatus === 'error' && 'Не удалось синхронизировать ключи.'}
              </span>
              {onSync && (
                <button
                  type="button"
                  onClick={onSync}
                  disabled={syncStatus === 'syncing'}
                  className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/40 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  Синхронизировать ключи
                </button>
              )}
            </div>
            {syncError && (
              <p role="alert" className="mt-2 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-danger">
                {syncError}
              </p>
            )}
          </>
        ) : (
          <p>
            Чтобы ключи с галочкой «Запомнить» синхронизировались между устройствами, войдите в
            аккаунт. <a href="#/login" className="font-medium text-accent hover:underline">Войти</a>
          </p>
        )}
      </section>

      {prefsState.migrationNotice && (
        <section
          role="status"
          className="rounded-xl border border-accent/30 bg-accent-soft/35 p-4 text-sm"
        >
          <p className="font-medium text-ink">Настройки AI перенесены в аккаунт</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Теперь один провайдер используется для генерации курсов и AI-ассистента.
          </p>
          <button
            type="button"
            onClick={() => {
              dismissMigrationNotice();
              refresh();
            }}
            className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Понятно
          </button>
        </section>
      )}

      {savedMessage && (
        <p
          role="status"
          className="rounded-lg border border-accent/30 bg-accent-soft/40 px-3 py-2 text-xs text-ink"
        >
          {savedMessage}
        </p>
      )}

      {activeView && active.connected ? (
        <section className="rounded-xl border border-accent/30 bg-accent-soft/30 p-5 sm:p-6">
          <p className="text-[10px] font-medium text-accent">Активный провайдер</p>
          <h3 className="mt-1 break-words font-display text-xl leading-snug">
            {getAiProvider(activeView.provider).label} · {activeView.model}
          </h3>
          <p className="mt-1 text-xs text-muted">
            {activeView.lastCheckedAt
              ? `Подключено · проверено ${formatCheckedAt(activeView.lastCheckedAt)}`
              : 'Подключено'}
          </p>
          {activeView.hasKey && activeView.keyMasked && (
            <p className="mt-1 break-all font-mono text-[11px] text-muted">
              Ключ: {activeView.keyMasked}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openEdit(activeView.provider)}
              className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Изменить
            </button>
            <button
              type="button"
              onClick={() => void handleProfileCheck(activeView.provider)}
              disabled={checking !== null}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              <CheckIcon className="h-3.5 w-3.5" />
              {checking === activeView.provider ? 'Проверяю…' : 'Проверить подключение'}
            </button>
          </div>
          {checkResults[activeView.provider] && (
            <ConnectionResultView result={checkResults[activeView.provider]} />
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h3 className="font-display text-xl leading-snug">AI-провайдер не подключён</h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Подключите ключ, чтобы создавать курсы и задавать вопросы AI-ассистенту в уроках.
          </p>
          {activeView && (
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Для профиля {getAiProvider(activeView.provider).label} не найден ключ в этом
              браузере. Введите его заново.
            </p>
          )}
          <button
            type="button"
            onClick={openAdd}
            className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <SparkIcon className="h-3.5 w-3.5" />
            Добавить провайдера
          </button>
        </section>
      )}

      {profiles.length > 0 && (
        <section aria-labelledby="ai-providers-list-heading">
          <h3 id="ai-providers-list-heading" className="font-display text-lg">
            Мои провайдеры
          </h3>
          <div className="mt-3 space-y-3">
            {profiles.map((profile) => {
              const providerPreset = getAiProvider(profile.provider);
              const result = checkResults[profile.provider];
              return (
                <div
                  key={profile.provider}
                  className="rounded-xl border border-line bg-surface p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                        {profile.isActive && (
                          <span className="inline-flex items-center gap-1 text-accent">
                            <CheckIcon className="h-3.5 w-3.5" />
                            <span className="sr-only">Активный провайдер:</span>
                          </span>
                        )}
                        <span>{providerPreset.label}</span>
                        {profile.isActive && (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                            Активен
                          </span>
                        )}
                      </p>
                      <p className="mt-1 break-all text-xs text-muted">{profile.model}</p>
                      <p className="mt-1 text-xs text-muted">
                        {profile.connected ? 'Подключено' : 'Не подключено'}
                      </p>
                      {profile.hasKey && profile.keyMasked && (
                        <p className="mt-1 break-all font-mono text-[11px] text-muted">
                          {profile.keyMasked}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveAiProvider(profile.provider);
                          notifyAiSettingsChanged();
                          refresh();
                        }}
                        disabled={profile.isActive || !profile.connected}
                        className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        Сделать активным
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(profile.provider)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        Изменить
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleProfileCheck(profile.provider)}
                        disabled={checking !== null}
                        className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        Проверить
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(profile.provider)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-danger/30 bg-surface px-3 py-2 text-xs text-danger transition hover:bg-danger/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        Удалить
                      </button>
                    </div>
                  </div>
                  {result && <ConnectionResultView result={result} />}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <SparkIcon className="h-3.5 w-3.5" />
            Добавить провайдера
          </button>
        </section>
      )}

      {editor && (
        <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-xl">
                {editor.mode === 'edit'
                  ? `Изменить подключение ${getAiProvider(editor.provider).label}`
                  : 'Добавить провайдера'}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Настройки действуют для генерации курсов, материалов уроков и AI-ассистента.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditor(null);
                setFormApiKey('');
                setShowKey(false);
              }}
              aria-label="Закрыть форму провайдера"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleFormSave} noValidate>
            <label className="block">
              <span className="text-[11px] text-muted">Провайдер</span>
              <select
                aria-label="Провайдер"
                value={formProvider}
                onChange={(event) => changeProvider(event.target.value as AiProviderId)}
                disabled={editor.mode === 'edit' || checking !== null}
                className="mt-1 w-full rounded-xl border border-line bg-paper/60 px-3 py-2 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
              >
                {AI_PROVIDERS.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.label}
                  </option>
                ))}
              </select>
            </label>

            {preset.id === 'custom' && (
              <div>
                <label className="block">
                  <span className="text-[11px] text-muted">Base URL</span>
                  <input
                    type="url"
                    value={formBaseUrl}
                    onChange={(event) => {
                      setFormBaseUrl(event.target.value);
                      clearFeedback();
                    }}
                    placeholder="http://localhost:11434/v1"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={checking !== null}
                    aria-invalid={formError?.field === 'baseUrl'}
                    aria-describedby={formError?.field === 'baseUrl' ? 'ai-base-url-error' : undefined}
                    className="mt-1 w-full rounded-xl bg-[#111111] px-3 py-2 font-mono text-xs text-[#f2f2f2] placeholder:text-[#f2f2f2]/40 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
                  />
                </label>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  Адрес до /v1: клиент сам добавит /chat/completions. Для Ollama подойдёт
                  http://localhost:11434/v1.
                </p>
                {formError?.field === 'baseUrl' && (
                  <p id="ai-base-url-error" role="alert" className="mt-1 text-[11px] text-danger">
                    {formError.message}
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block">
                <span className="text-[11px] text-muted">
                  API-ключ {preset.label}
                  {preset.requiresKey ? '' : ' (необязательно)'}
                </span>
                <div className="relative mt-1">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={formApiKey}
                    onChange={(event) => {
                      setFormApiKey(event.target.value);
                      clearFeedback();
                    }}
                    placeholder={
                      editingView?.hasKey
                        ? `${editingView.keyMasked} (оставьте пустым, чтобы не менять)`
                        : preset.keyPlaceholder
                    }
                    autoComplete="off"
                    spellCheck={false}
                    disabled={checking !== null}
                    aria-invalid={formError?.field === 'apiKey'}
                    aria-describedby={formError?.field === 'apiKey' ? 'ai-api-key-error' : undefined}
                    className="w-full rounded-xl bg-[#111111] px-3 py-2 pr-24 font-mono text-xs text-[#f2f2f2] placeholder:text-[#f2f2f2]/40 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((value) => !value)}
                    aria-label={showKey ? 'Скрыть API-ключ' : 'Показать API-ключ'}
                    className="absolute inset-y-1 right-1 inline-flex items-center rounded-lg px-2.5 text-[11px] text-[#f2f2f2]/80 transition hover:text-[#f2f2f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {showKey ? 'Скрыть' : 'Показать'}
                  </button>
                </div>
              </label>
              {editor.mode === 'edit' && editingView?.hasKey && (
                <p className="mt-1 text-[10px] leading-relaxed text-muted">
                  Текущий ключ: {editingView.keyMasked}. Оставьте поле пустым, чтобы сохранить его
                  без изменений.
                </p>
              )}
              {formError?.field === 'apiKey' && (
                <p id="ai-api-key-error" role="alert" className="mt-1 text-[11px] text-danger">
                  {formError.message}
                </p>
              )}
            </div>

            <div>
              <label className="block">
                <span className="text-[11px] text-muted">Модель</span>
                <input
                  type="text"
                  list="ai-provider-models"
                  value={formModel}
                  onChange={(event) => {
                    setFormModel(event.target.value);
                    clearFeedback();
                  }}
                  placeholder={preset.defaultModel || 'ID модели'}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={checking !== null}
                  aria-invalid={formError?.field === 'model'}
                  aria-describedby={formError?.field === 'model' ? 'ai-model-error' : undefined}
                  className="mt-1 w-full rounded-xl bg-[#111111] px-3 py-2 font-mono text-xs text-[#f2f2f2] placeholder:text-[#f2f2f2]/40 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
                />
                <datalist id="ai-provider-models">
                  {preset.models.map((model) => (
                    <option key={model} value={model} />
                  ))}
                </datalist>
              </label>
              {formError?.field === 'model' && (
                <p id="ai-model-error" role="alert" className="mt-1 text-[11px] text-danger">
                  {formError.message}
                </p>
              )}
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                {preset.note ?? `По умолчанию — ${preset.defaultModel}.`}
                {preset.keysUrl && (
                  <>
                    {' '}
                    <a
                      href={preset.keysUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-accent hover:underline"
                    >
                      Получить ключ в {preset.label}
                    </a>
                  </>
                )}
              </p>
            </div>

            <label className="flex items-start gap-2 text-xs leading-relaxed text-muted">
              <input
                type="checkbox"
                checked={formRemember}
                onChange={(event) => {
                  setFormRemember(event.target.checked);
                  setSavedMessage('');
                }}
                disabled={checking !== null}
                className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
              />
              <span>
                Запомнить ключ и синхронизировать с аккаунтом. Без галочки ключ действует до
                перезагрузки вкладки и не отправляется в аккаунт.
              </span>
            </label>

            <div className="space-y-2 rounded-xl border border-line bg-paper/60 p-3 text-[11px] leading-relaxed text-muted">
              <p>
                Запросы отправляются напрямую из браузера в выбранный сервис.
                <br />
                При запоминании ключ сохраняется в вашем аккаунте (защищён RLS Supabase) и
                синхронизируется между устройствами.
              </p>
              <p className="flex items-start gap-2">
                <WarningIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                <span>
                  Не включайте запоминание на общем компьютере: сохранённый ключ станет доступен
                  на других устройствах вашего аккаунта.
                </span>
              </p>
            </div>

            {formError && !formError.field && (
              <p role="alert" className="text-xs text-danger">
                {formError.message}
              </p>
            )}

            {formResult && <ConnectionResultView result={formResult} />}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleFormCheck()}
                disabled={checking !== null}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <CheckIcon className="h-3.5 w-3.5" />
                {checking === FORM_CHECK_KEY ? 'Проверяю…' : 'Проверить подключение'}
              </button>
              <button
                type="submit"
                disabled={checking !== null}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                Сохранить
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditor(null);
                  setFormApiKey('');
                  setShowKey(false);
                }}
                className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-xs text-muted transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Отмена
              </button>
            </div>
          </form>
        </section>
      )}

      {removePreset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-ai-provider-title"
        >
          <button
            type="button"
            aria-label="Закрыть окно удаления ключа"
            className="absolute inset-0 bg-ink/30"
            onClick={() => setPendingDelete(null)}
          />
          <div className="relative w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl">
            <h3 id="delete-ai-provider-title" className="font-display text-xl leading-snug">
              Удалить ключ {removePreset.label}?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              После удаления AI-функции перестанут работать на этом устройстве, пока ключ не будет
              введён снова.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-danger px-4 py-2 text-xs font-medium text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/50"
              >
                <TrashIcon className="h-3.5 w-3.5" />
                Удалить ключ
              </button>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                autoFocus
                className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
