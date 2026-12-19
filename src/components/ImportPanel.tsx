import { useEffect, useMemo, useRef, useState } from 'react';
import type { CourseBlueprint } from '../types';
import { analyzeCourse } from '../lib/courseQuality';
import { buildCourseRepairPrompt } from '../lib/prompt';
import { MAX_IMPORT_TEXT, parseBlueprintText, type ParseResult } from '../lib/validate';
import { formatMinutes } from '../lib/plan';
import { plural } from '../lib/text';
import { CopyButton } from './CopyButton';
import {
  ArrowRightIcon,
  CheckIcon,
  CloseIcon,
  CodeIcon,
  UploadIcon,
  WarningIcon,
} from './Icons';

interface ImportPanelProps {
  demoJson: string;
  onImport: (course: CourseBlueprint) => void;
}

const PLACEHOLDER = `{
  "schema": "course-blueprint/v1",
  "title": "Мой курс",
  "modules": [
    {
      "title": "Модуль 1",
      "lessons": [
        {
          "title": "Урок",
          "type": "reading",
          "estimated_minutes": 30,
          "content": "## Текст урока"
        }
      ]
    }
  ]
}`;

export function ImportPanel({ demoJson, onImport }: ImportPanelProps) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ParseResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!text.trim()) {
      setResult(null);
      return;
    }
    const timer = window.setTimeout(() => setResult(parseBlueprintText(text)), 180);
    return () => window.clearTimeout(timer);
  }, [text]);

  async function readFile(file: File) {
    setFileError(null);
    if (file.size > MAX_IMPORT_TEXT) {
      setFileError(
        `Файл больше ${MAX_IMPORT_TEXT.toLocaleString('ru-RU')} байт — похоже, это не JSON курса.`,
      );
      return;
    }
    try {
      const content = await file.text();
      if (content.length > MAX_IMPORT_TEXT) {
        setFileError(
          `JSON больше ${MAX_IMPORT_TEXT.toLocaleString('ru-RU')} символов — уменьшите курс или разбейте его на части.`,
        );
        return;
      }
      setText(content);
    } catch {
      setFileError('Не удалось прочитать файл.');
    }
  }

  function handleTextChange(value: string) {
    if (value.length > MAX_IMPORT_TEXT) {
      setFileError(
        `JSON больше ${MAX_IMPORT_TEXT.toLocaleString('ru-RU')} символов — уменьшите курс или разбейте его на части.`,
      );
      return;
    }
    setFileError(null);
    setText(value);
  }

  const status: 'empty' | 'valid' | 'invalid' = !result ? 'empty' : result.ok ? 'valid' : 'invalid';

  const lessonsCount = result?.ok
    ? result.course.modules.reduce((sum, module) => sum + module.lessons.length, 0)
    : 0;
  const minutes = result?.ok
    ? result.course.modules.reduce(
        (sum, module) =>
          sum + module.lessons.reduce((acc, lesson) => acc + lesson.estimated_minutes, 0),
        0,
      )
    : 0;

  const quality = useMemo(
    () => (result?.ok ? analyzeCourse(result.course) : []),
    [result],
  );

  return (
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl">JSON курса</h2>
          <p className="mt-1 text-sm text-muted">Вставьте файл или перетащите его в поле ниже.</p>
        </div>
        <span
          className={[
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium',
            status === 'valid' && 'bg-accent-soft text-accent',
            status === 'invalid' && 'bg-danger/10 text-danger',
            status === 'empty' && 'bg-paper text-muted',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span
            className={[
              'h-1.5 w-1.5 rounded-full',
              status === 'valid' && 'bg-accent',
              status === 'invalid' && 'bg-danger',
              status === 'empty' && 'bg-muted/50',
            ]
              .filter(Boolean)
              .join(' ')}
          />
          {status === 'valid' ? 'Валиден' : status === 'invalid' ? 'Есть ошибки' : 'Ожидание'}
        </span>
      </div>

      <div
        className="relative mt-4"
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files[0];
          if (file) void readFile(file);
        }}
      >
        <textarea
          value={text}
          onChange={(event) => handleTextChange(event.target.value)}
          spellCheck={false}
          placeholder={PLACEHOLDER}
          aria-label="JSON курса"
          className="min-h-[300px] w-full resize-y rounded-xl bg-[#111111] p-4 font-mono text-[12px] leading-relaxed text-[#f2f2f2] placeholder:text-[#f2f2f2]/40 focus:border-accent/50 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
        {dragging && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-accent bg-accent-soft/85 text-accent">
            <UploadIcon className="h-6 w-6" />
            <span className="text-sm font-medium">Отпустите файл</span>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium transition hover:border-accent/50 hover:bg-accent-soft/60"
        >
          <UploadIcon className="h-3.5 w-3.5" />
          Загрузить файл
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json,text/plain"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void readFile(file);
            event.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => {
            setFileError(null);
            setText(demoJson);
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium transition hover:border-accent/50 hover:bg-accent-soft/60"
        >
          <CodeIcon className="h-3.5 w-3.5" />
          Подставить демо
        </button>
        {text && (
          <button
            type="button"
            onClick={() => {
              setFileError(null);
              setText('');
            }}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-xs text-muted transition hover:text-ink"
          >
            <CloseIcon className="h-3.5 w-3.5" />
            Очистить
          </button>
        )}
        <span className="ml-auto text-[11px] text-muted">{text.length.toLocaleString('ru-RU')} символов</span>
      </div>

      {fileError && (
        <p className="mt-3 rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-xs text-danger">{fileError}</p>
      )}

      {result && !result.ok && (
        <div className="mt-4 rounded-xl border border-danger/25 bg-danger/5 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-danger">
            <WarningIcon className="h-4 w-4" />
            Не получилось прочитать файл
          </p>
          <ul className="mt-2 space-y-1.5">
            {result.issues.slice(0, 8).map((issue, index) => (
              <li key={`${issue.path}-${index}`} className="text-xs leading-relaxed text-ink/80">
                {issue.path && (
                  <code className="mr-1.5 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-danger">
                    {issue.path}
                  </code>
                )}
                {issue.message}
              </li>
            ))}
          </ul>
          {result.issues.length > 8 && (
            <p className="mt-2 text-[11px] text-muted">И ещё {result.issues.length - 8}…</p>
          )}
        </div>
      )}

      {result?.ok && (
        <div className="mt-4 rounded-xl border border-accent/25 bg-accent-soft/50 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-accent">
            <CheckIcon className="h-4 w-4" />
            Файл валиден по схеме course-blueprint/v1
          </p>
          <h3 className="mt-2 font-display text-lg leading-snug">{result.course.title}</h3>
          <p className="mt-1 text-xs text-muted">
            {result.course.modules.length}{' '}
            {plural(result.course.modules.length, ['модуль', 'модуля', 'модулей'])} · {lessonsCount}{' '}
            {plural(lessonsCount, ['урок', 'урока', 'уроков'])} · {formatMinutes(minutes)}
          </p>

          {result.warnings.length > 0 && (
            <ul className="mt-3 space-y-1">
              {result.warnings.map((warning) => (
                <li key={warning} className="text-[11px] leading-relaxed text-danger">
                  {warning}
                </li>
              ))}
            </ul>
          )}

          {quality.length > 0 && (
            <div className="mt-3 rounded-xl border border-line bg-paper/70 p-3">
              <p className="text-xs font-medium text-ink">
                Стоит поправить перед импортом
              </p>
              <ul className="mt-1.5 space-y-1">
                {quality.slice(0, 5).map((note, index) => (
                  <li
                    key={`${note.path}-${index}`}
                    className="text-[11px] leading-relaxed text-muted"
                  >
                    {note.message}
                  </li>
                ))}
              </ul>
              {quality.length > 5 && (
                <p className="mt-1.5 text-[11px] text-muted">И ещё {quality.length - 5}…</p>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                Это советы, а не ошибки схемы: импорт доступен.
              </p>
              <CopyButton
                text={buildCourseRepairPrompt(result.course, quality)}
                label="Скопировать промпт исправлений"
                className="mt-3"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => onImport(result.course)}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2"
          >
            Импортировать курс
            <ArrowRightIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </section>
  );
}
