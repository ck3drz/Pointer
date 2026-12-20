import { useEffect, useId, useRef, useState } from 'react';
import { getAiProvider, type AiProviderId } from '../lib/aiProviders';
import type { ActiveAiConfig, AiProviderProfileView } from '../lib/aiSettings';
import { accountAiHref } from '../lib/routes';
import { ArrowRightIcon, CheckIcon, ChevronDownIcon, SparkIcon } from './Icons';

interface AiProviderPickerProps {
  active: ActiveAiConfig;
  profiles: AiProviderProfileView[];
  onSelect: (provider: AiProviderId) => void;
  returnTo?: string;
}

export function AiProviderPicker({
  active,
  profiles,
  onSelect,
  returnTo = '/ai',
}: AiProviderPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const activeProvider = active.provider ? getAiProvider(active.provider) : null;
  const label =
    active.connected && activeProvider ? `${activeProvider.label} · ${active.model}` : 'Не выбран';

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative max-w-full">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        title="Выбрать AI-провайдера"
        className={[
          'inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border bg-surface px-3.5 py-1.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
          active.connected
            ? 'border-line text-ink hover:border-accent/40'
            : 'border-accent/40 text-ink hover:border-accent/60',
        ].join(' ')}
      >
        <SparkIcon className={`h-3.5 w-3.5 shrink-0 ${active.connected ? 'text-accent' : 'text-muted'}`} />
        <span className="shrink-0 text-muted">Провайдер:</span>
        <span className="max-w-[15rem] truncate font-medium text-ink">{label}</span>
        <ChevronDownIcon
          className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Выбор AI-провайдера"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-2 shadow-[0_12px_32px_-16px_rgba(17,17,17,0.35)]"
        >
          <p className="px-2 pb-1 pt-1 text-[10px] text-muted">Провайдер для создания курса</p>
          {profiles.length === 0 ? (
            <p className="px-2 py-2 text-xs leading-relaxed text-muted">
              На аккаунте пока нет сохранённых AI-провайдеров.
            </p>
          ) : (
            <ul className="space-y-1">
              {profiles.map((profile) => {
                const provider = getAiProvider(profile.provider);
                return (
                  <li key={profile.provider}>
                    <button
                      type="button"
                      onClick={() => {
                        if (profile.isActive) {
                          setOpen(false);
                          return;
                        }
                        onSelect(profile.provider);
                        setOpen(false);
                      }}
                      disabled={!profile.connected}
                      aria-pressed={profile.isActive}
                      className={[
                        'flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                        profile.isActive
                          ? 'bg-accent-soft text-ink'
                          : profile.connected
                            ? 'text-ink hover:bg-paper'
                            : 'cursor-not-allowed text-muted opacity-70',
                      ].join(' ')}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                        {profile.isActive && <CheckIcon className="h-3.5 w-3.5 text-accent" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">
                          {provider.label}
                          {profile.isActive ? ' · активен' : ''}
                        </span>
                        <span className="block truncate text-[11px] text-muted">{profile.model}</span>
                        {!profile.connected && (
                          <span className="block text-[10px] text-danger">
                            Ключ не введён в этом браузере
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-2 border-t border-line pt-2">
            <a
              href={accountAiHref(returnTo)}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-accent transition hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {profiles.length === 0 ? 'Открыть настройки AI' : 'Настроить AI в аккаунте'}
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
