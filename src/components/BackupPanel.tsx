import { useRef, useState } from 'react';
import type { AppState } from '../types';
import {
  backupFilename,
  MAX_BACKUP_CHARS,
  parseBackupText,
  type BackupMode,
  type BackupParseResult,
} from '../lib/backup';
import { formatSyncMoment } from '../lib/syncStatus';
import { plural } from '../lib/text';
import { CheckIcon, CloseIcon, DownloadIcon, UploadIcon, WarningIcon } from './Icons';

interface BackupPanelProps {
  state: AppState;
  lastLocalSavedAt: number | null;
  onDownload: () => void;
  onRestore: (backup: AppState, mode: BackupMode) => void;
  /** Показывать опасную зону очистки (в гостевом и локальном режиме). */
  onClear?: () => void;
}

export function BackupPanel({
  state,
  lastLocalSavedAt,
  onDownload,
  onRestore,
  onClear,
}: BackupPanelProps) {
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<BackupParseResult | null>(null);
  const [mode, setMode] = useState<BackupMode>('add');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function checkText(value: string) {
    setApplied(null);
    setFileError(null);
    setReplaceConfirmed(false);
    const next = parseBackupText(value);
    setParsed(next);
    return next;
  }

  async function readFile(file: File) {
    setFileError(null);
    if (file.size > MAX_BACKUP_CHARS) {
      setParsed(null);
      setFileError('Файл слишком большой для резервной копии.');
      return;
    }
    try {
      const content = await file.text();
      setText(content);
      checkText(content);
    } catch {
      setParsed(null);
      setFileError('Не удалось прочитать файл резервной копии.');
    }
  }

  function handleApply() {
    if (!parsed?.ok) return;
    if (mode === 'replace' && !replaceConfirmed) return;
    onRestore(parsed.state, mode);
    setApplied(
      mode === 'replace'
        ? `Библиотека заменена: ${parsed.preview.courses} ${plural(parsed.preview.courses, ['курс', 'курса', 'курсов'])}.`
        : `Копия добавлена в библиотеку: ${parsed.preview.courses} ${plural(parsed.preview.courses, ['курс', 'курса', 'курсов'])}.`,
    );
    setParsed(null);
    setText('');
    setReplaceConfirmed(false);
    setMode('add');
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-6" aria-label="Резервные копии">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl">Резервные копии и экспорт</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Скачайте всю библиотеку: курсы, прогресс, заметки, аннотации, блоки и расписание.
            AI-ключи и история чатов в копию не попадают.
          </p>
        </div>
        <button
          type="button"
          onClick={onDownload}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <DownloadIcon className="h-4 w-4" />
          Скачать резервную копию
        </button>
      </div>

      <p role="status" className="mt-3 text-xs leading-relaxed text-muted">
        Статус последнего локального сохранения:{' '}
        <span className="text-ink">
          {lastLocalSavedAt
            ? formatSyncMoment(lastLocalSavedAt)
            : 'ещё не выполнялось'}
        </span>
        . В библиотеке сейчас {state.courses.length}{' '}
        {plural(state.courses.length, ['курс', 'курса', 'курсов'])}.
      </p>

      <div className="mt-6 border-t border-line pt-5">
        <h3 className="font-display text-lg">Восстановить из копии</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Загрузите файл или вставьте JSON резервной копии. Перед применением покажем состав и
          проверим формат. Формат {backupFilename(new Date(2026, 11, 21)).replace(/^pointer-backup-|\.json$/g, '')}{' '}
          совместим со старыми копиями pointer-backup/v1.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <UploadIcon className="h-4 w-4 text-muted" />
            Выбрать файл копии
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            aria-label="Файл резервной копии"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
              event.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => checkText(text)}
            disabled={!text.trim()}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Проверить копию
          </button>
        </div>

        <label className="mt-3 block text-xs text-muted">
          JSON резервной копии
          <textarea
            value={text}
            onChange={(event) => {
              setApplied(null);
              setText(event.target.value);
            }}
            rows={4}
            placeholder="{&quot;schema&quot;: &quot;pointer-backup/v2&quot;, ...}"
            aria-label="JSON резервной копии"
            className="mt-1.5 w-full resize-y rounded-lg border border-line bg-paper/60 px-3 py-2 font-mono text-[12px] text-ink placeholder:text-muted/50 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </label>

        {fileError && (
          <p role="alert" className="mt-3 rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-xs text-danger">
            {fileError}
          </p>
        )}

        {parsed && !parsed.ok && (
          <div role="alert" className="mt-4 rounded-xl border border-danger/25 bg-danger/5 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-danger">
              <WarningIcon className="h-4 w-4" />
              Копию нельзя применить
            </p>
            <ul className="mt-2 space-y-1.5">
              {parsed.issues.map((issue, index) => (
                <li key={`${issue.path}-${index}`} className="text-xs leading-relaxed text-ink/80">
                  <code className="mr-1.5 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-danger">
                    {issue.path}
                  </code>
                  {issue.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {parsed?.ok && (
          <div className="mt-4 rounded-xl border border-accent/25 bg-accent-soft/45 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-accent">
              <CheckIcon className="h-4 w-4" />
              Копия проверена · версия {parsed.sourceVersion}
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-4">
              <div>
                <dt>Курсы</dt>
                <dd className="font-medium text-ink">{parsed.preview.courses}</dd>
              </div>
              <div>
                <dt>Уроки</dt>
                <dd className="font-medium text-ink">{parsed.preview.lessons}</dd>
              </div>
              <div>
                <dt>Заметки</dt>
                <dd className="font-medium text-ink">{parsed.preview.notes}</dd>
              </div>
              <div>
                <dt>Аннотации</dt>
                <dd className="font-medium text-ink">{parsed.preview.annotations}</dd>
              </div>
            </dl>
            {parsed.preview.warnings.length > 0 && (
              <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-muted">
                {parsed.preview.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}
            {parsed.state.courses.length === 0 && (
              <p className="mt-2 text-xs text-muted">В копии нет курсов — будет восстановлен только прогрес</p>
            )}

            <fieldset className="mt-4">
              <legend className="text-xs font-medium text-ink">Как применить копию</legend>
              <div className="mt-2 space-y-2 text-sm">
                <label className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="backup-mode"
                    value="add"
                    checked={mode === 'add'}
                    onChange={() => {
                      setMode('add');
                      setReplaceConfirmed(false);
                    }}
                    className="mt-1 accent-[var(--color-accent)]"
                  />
                  <span>
                    <span className="block font-medium text-ink">Добавить к существующей</span>
                    <span className="block text-xs text-muted">
                      Текущие курсы останутся; совпадающие id получат новые копии.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="backup-mode"
                    value="replace"
                    checked={mode === 'replace'}
                    onChange={() => setMode('replace')}
                    className="mt-1 accent-[var(--color-accent)]"
                  />
                  <span>
                    <span className="block font-medium text-ink">Заменить библиотеку</span>
                    <span className="block text-xs text-muted">
                      Текущие курсы, прогресс и расписание будут заменены содержимым копии.
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>

            {mode === 'replace' && (
              <label className="mt-3 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-surface p-3 text-xs leading-relaxed text-ink">
                <input
                  type="checkbox"
                  checked={replaceConfirmed}
                  onChange={(event) => setReplaceConfirmed(event.target.checked)}
                  className="mt-0.5 accent-[var(--color-accent)]"
                />
                Понимаю, что текущая библиотека ({state.courses.length}{' '}
                {plural(state.courses.length, ['курс', 'курса', 'курсов'])}) будет заменена.
              </label>
            )}

            <button
              type="button"
              onClick={handleApply}
              disabled={mode === 'replace' && !replaceConfirmed}
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              {mode === 'replace' ? 'Заменить библиотеку' : 'Добавить из копии'}
            </button>
          </div>
        )}

        {applied && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-accent/25 bg-accent-soft/45 p-3 text-sm text-ink">
            <p role="status">{applied}</p>
            <button
              type="button"
              onClick={() => setApplied(null)}
              aria-label="Закрыть сообщение о восстановлении"
              className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-ink"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {onClear && state.courses.length > 0 && (
        <div className="mt-6 border-t border-line pt-4">
          <button
            type="button"
            onClick={() => {
              const confirmed = window.confirm(
                'Очистить библиотеку? Все курсы, прогресс, заметки и расписание исчезнут с этого устройства. Сначала скачайте резервную копию.',
              );
              if (confirmed) onClear();
            }}
            className="text-xs text-danger underline decoration-danger/30 underline-offset-4 hover:decoration-danger"
          >
            Очистить библиотеку
          </button>
        </div>
      )}
    </section>
  );
}
