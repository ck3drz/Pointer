import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CourseBlueprint } from '../types';
import type { ValidationIssue } from '../lib/validate';
import { buildLessonPrompt, parseLessonMaterial, type LessonPatch } from '../lib/lessonMaterial';
import { lessonQualityNotes } from '../lib/courseQuality';
import { describeAiError, generateLesson, retryReason } from '../lib/aiGeneration';
import { getActiveAiConfig } from '../lib/aiSettings';
import { getAiProvider } from '../lib/aiProviders';
import { accountAiHref, safeReturnTo } from '../lib/routes';
import { chatCompletion, type ChatFn } from '../lib/aiApi';
import { CopyButton } from './CopyButton';
import { CheckIcon, CloseIcon, PencilIcon, PlusIcon, SparkIcon } from './Icons';

interface LessonMaterialProps {
  course: CourseBlueprint;
  moduleIndex: number;
  lessonIndex: number;
  hasContent: boolean;
  onApply: (patch: LessonPatch) => void;
}

function StepNumber({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium tabular-nums text-accent">
      {children}
    </span>
  );
}

export function LessonMaterial({
  course,
  moduleIndex,
  lessonIndex,
  hasContent,
  onApply,
}: LessonMaterialProps) {
  const [open, setOpen] = useState(!hasContent);
  const [text, setText] = useState('');
  const [issues, setIssues] = useState<ValidationIssue[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [applied, setApplied] = useState(false);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiIssues, setAiIssues] = useState<ValidationIssue[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const prompt = buildLessonPrompt(course, moduleIndex, lessonIndex);
  const aiConfig = getActiveAiConfig();
  const provider = aiConfig.provider ? getAiProvider(aiConfig.provider) : null;
  const activeModel = aiConfig.model;
  const aiReady = aiConfig.connected;
  const currentPath =
    typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '').split('?')[0];
  const aiSettingsHref = accountAiHref(safeReturnTo(currentPath));

  function qualityWarnings(patch: LessonPatch, base: string[]): string[] {
    const lesson = course.modules[moduleIndex]?.lessons[lessonIndex];
    if (!lesson) return base;

    const notes = lessonQualityNotes({
      ...lesson,
      content: patch.content,
      resources: patch.resources ?? lesson.resources,
      quiz: patch.quiz ?? lesson.quiz,
    });

    return [...new Set([...base, ...notes.map((note) => note.message)])];
  }

  function apply() {
    const result = parseLessonMaterial(text);
    if (!result.ok) {
      setIssues(result.issues);
      setWarnings([]);
      return;
    }

    setIssues(null);
    const nextWarnings = qualityWarnings(result.patch, result.warnings);
    setWarnings(nextWarnings);
    setApplied(true);
    setText('');
    onApply(result.patch);
    if (nextWarnings.length === 0) setOpen(false);
  }

  async function generateWithByok() {
    if (aiBusy) return;
    const config = getActiveAiConfig();
    if (!config.connected || !config.provider) {
      setAiError('AI-провайдер не подключён. Откройте настройки AI в аккаунте и добавьте ключ.');
      return;
    }
    const activeProvider = getAiProvider(config.provider);
    setAiBusy(true);
    setAiError('');
    setAiIssues([]);
    setAiNotice(`Запрос ушёл в ${activeProvider.label}…`);
    setIssues(null);

    const controller = new AbortController();
    abortRef.current = controller;
    const chat: ChatFn = (options) =>
      chatCompletion(
        { provider: config.provider!, baseUrl: config.baseUrl, apiKey: config.apiKey },
        options,
      );

    try {
      const result = await generateLesson(chat, course, moduleIndex, lessonIndex, {
        model: config.model,
        signal: controller.signal,
        onRetry: ({ delayMs, error }) => {
          const seconds = Math.ceil(delayMs / 1000);
          const reason = retryReason(error);
          setAiNotice(
            seconds > 0 ? `${reason} Повторяю через ${seconds} с…` : `${reason} Повторяю…`,
          );
        },
      });

      setAiNotice('');
      const nextWarnings = qualityWarnings(result.patch, result.warnings);
      setWarnings(nextWarnings);
      setApplied(true);
      onApply(result.patch);
      if (nextWarnings.length === 0) setOpen(false);
    } catch (error) {
      setAiNotice('');
      if (controller.signal.aborted) {
        setAiError('Генерация остановлена.');
      } else {
        const info = describeAiError(error);
        setAiError(info.message);
        setAiIssues(info.issues);
      }
    } finally {
      setAiBusy(false);
      abortRef.current = null;
    }
  }

  if (hasContent && !open) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted">
          Материал можно заменить: промпт соберёт урок заново по тому же плану.
        </p>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setApplied(false);
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted transition hover:border-accent/40 hover:text-ink"
        >
          <PencilIcon className="h-3.5 w-3.5" />
          Перегенерировать материал
        </button>
      </div>
    );
  }

  return (
    <section
      className={[
        'mt-4 rounded-xl border p-5',
        hasContent ? 'border-line bg-surface' : 'border-accent/25 bg-accent-soft/25',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] text-muted">
            {hasContent ? 'Материал урока' : 'Материала пока нет'}
          </p>
          <h2 className="mt-1 font-display text-xl leading-tight">
            {hasContent ? 'Перегенерировать урок' : 'Соберите урок за два шага'}
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
            Промпт просит у модели только один урок — это дешевле, чем генерировать весь курс, и
            подходит для бесплатных лимитов.
          </p>
        </div>

        {hasContent && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Свернуть генератор"
            className="rounded-full p-1.5 text-muted transition hover:bg-paper hover:text-ink"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-5 rounded-xl border border-accent/25 bg-accent-soft/30 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <SparkIcon className="h-4 w-4 text-accent" />
              Собрать с помощью BYOK
            </p>
            <p className="mt-1 max-w-lg text-[11px] leading-relaxed text-muted">
              {provider
                ? `поинтер отправит в ${provider.label} план курса и этот урок, а ответ сразу вставит в материал. Ключ остаётся в браузере.`
                : 'Подключите AI-провайдера в настройках аккаунта, чтобы собирать материал урока автоматически.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {aiReady ? (
              <button
                type="button"
                onClick={() => void generateWithByok()}
                disabled={aiBusy}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
              >
                <SparkIcon className="h-3.5 w-3.5" />
                {aiBusy ? 'Собираю…' : 'Собрать урок'}
              </button>
            ) : (
              <a
                href={aiSettingsHref}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong"
              >
                Открыть настройки AI
              </a>
            )}
          </div>
        </div>

        {aiBusy && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/60 px-3 py-2">
            <p className="text-[11px] leading-relaxed text-muted">
              {aiNotice || `Запрос ушёл в ${provider?.label ?? 'провайдер'}…`}
            </p>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[11px] text-muted transition hover:border-danger/40 hover:text-danger"
            >
              <CloseIcon className="h-3 w-3" />
              Остановить
            </button>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/60 px-3 py-2 text-[11px] text-muted">
          {aiConfig.connected && provider ? (
            <span>
              Используется <span className="font-medium text-ink">{provider.label} · {activeModel}</span>
            </span>
          ) : (
            <span>AI-провайдер не подключён.</span>
          )}
          <a href={aiSettingsHref} className="font-medium text-accent hover:underline">
            {aiConfig.connected ? 'Изменить в настройках аккаунта' : 'Открыть настройки AI'}
          </a>
        </div>

        {aiError && (
          <div className="mt-3 rounded-xl border border-danger/25 bg-danger/5 px-3 py-2">
            <p className="text-xs leading-relaxed text-danger">{aiError}</p>
            {aiIssues.length > 0 && (
              <ul className="mt-1.5 space-y-1">
                {aiIssues.slice(0, 6).map((issue, index) => (
                  <li
                    key={`${issue.path}-${index}`}
                    className="text-[11px] leading-relaxed text-ink/80"
                  >
                    {issue.path && (
                      <code className="mr-1.5 rounded bg-surface px-1 py-0.5 font-mono text-[10px] text-danger">
                        {issue.path}
                      </code>
                    )}
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="mt-5 space-y-5">
        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="text-[10px] text-muted">Или вручную</span>
          <span className="h-px flex-1 bg-line" />
        </div>

        <div className="flex gap-3">
          <StepNumber>1</StepNumber>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Скопируйте промпт урока</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Вставьте его в любую нейросеть — даже в бесплатную версию.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CopyButton text={prompt} label="Скопировать промпт урока" />
              <details className="text-xs text-muted">
                <summary className="cursor-pointer select-none hover:text-ink">
                  Посмотреть промпт
                </summary>
                <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-[#111111] p-3 font-mono text-[10px] text-[#f2f2f2] leading-relaxed whitespace-pre-wrap">
                  {prompt}
                </pre>
              </details>
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <StepNumber>2</StepNumber>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Вставьте ответ нейросети</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              Подойдёт JSON урока или просто Markdown — разберём оба варианта.
            </p>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={6}
              spellCheck={false}
              placeholder={'{\n  "title": "…",\n  "content": "## …"\n}\n\nили просто текст урока в Markdown'}
              className="mt-2 w-full resize-y rounded-xl bg-[#111111] p-3 font-mono text-[11px] leading-relaxed text-[#f2f2f2] placeholder:text-[#f2f2f2]/40 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>
        </div>
      </div>

      {issues && issues.length > 0 && (
        <div className="mt-4 rounded-xl border border-danger/25 bg-danger/5 p-3">
          <p className="text-xs font-medium text-danger">Не получилось разобрать ответ</p>
          <ul className="mt-1.5 space-y-1">
            {issues.slice(0, 6).map((issue, index) => (
              <li key={`${issue.path}-${index}`} className="text-[11px] leading-relaxed text-ink/80">
                {issue.path && (
                  <code className="mr-1.5 rounded bg-surface px-1 py-0.5 font-mono text-[10px] text-danger">
                    {issue.path}
                  </code>
                )}
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {applied && warnings.length > 0 && (
        <div className="mt-4 rounded-xl border border-line bg-paper p-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
            <CheckIcon className="h-3.5 w-3.5 text-accent" />
            Материал применён
          </p>
          <ul className="mt-1 space-y-1">
            {warnings.map((warning) => (
              <li key={warning} className="text-[11px] leading-relaxed text-muted">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted">Материал заменит содержание и материалы урока.</p>
        <button
          type="button"
          onClick={apply}
          disabled={!text.trim()}
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          Применить материал
        </button>
      </div>
    </section>
  );
}
