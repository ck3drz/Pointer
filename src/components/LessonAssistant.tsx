import { useEffect, useRef, useState } from 'react';
import type { Lesson } from '../types';
import { chatCompletion } from '../lib/aiApi';
import { getAiProvider } from '../lib/aiProviders';
import { getActiveAiConfig } from '../lib/aiSettings';
import {
  buildAssistantMessages,
  classifyAssistantError,
  describeSentContext,
  QUICK_COMMANDS,
  stashPendingAiSelection,
  type AssistantMode,
  type AssistantSelection,
} from '../lib/assistant';
import { accountAiHref, safeReturnTo } from '../lib/routes';
import { useOnline } from '../lib/useOnline';
import {
  clearChatEntries,
  createChatEntryId,
  loadChatEntries,
  saveChatEntries,
  type ChatEntry,
} from '../lib/assistantChat';
import { parseLessonFixResponse, qualityMessages } from '../lib/lessonFix';
import { TYPE_LABEL } from '../lib/lessonTypes';
import type { LessonPatch } from '../lib/lessonMaterial';
import { Markdown } from './Markdown';
import { FragmentQuote } from './FragmentQuote';

interface Spent {
  tokens: number;
  cost: number;
}

/** Панель ассистента урока справа: компактная шапка, лента сообщений и поле ввода внизу. */
export function LessonAssistant({
  courseTitle,
  lesson,
  selection,
  notes,
  chatStorageKey,
  chatKey,
  onClose,
  onClearSelection,
  onJumpToSelection,
  onApplyLesson,
}: {
  courseTitle: string;
  lesson: Lesson;
  selection: AssistantSelection | null;
  notes: string;
  chatStorageKey: string;
  chatKey: string;
  onClose: () => void;
  onClearSelection: () => void;
  onJumpToSelection: (selection: AssistantSelection) => void;
  onApplyLesson: (patch: LessonPatch) => void;
}) {
  const online = useOnline();
  const aiConfig = getActiveAiConfig();
  const provider = aiConfig.provider ? getAiProvider(aiConfig.provider) : null;
  const [includeNotes, setIncludeNotes] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>(() => loadChatEntries(chatStorageKey, chatKey));
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [spent, setSpent] = useState<Spent>({ tokens: 0, cost: 0 });
  const hydratedRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    saveChatEntries(chatStorageKey, chatKey, entries);
  }, [chatStorageKey, chatKey, entries]);

  const model = aiConfig.model;
  const hasKey = aiConfig.connected && aiConfig.provider !== null;
  const hasSelection = Boolean(selection?.selectedText.trim());
  const sent = describeSentContext({ hasSelection, includeNotes });
  const currentHash =
    typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '').split('?')[0];
  const returnTo = safeReturnTo(currentHash) ?? '/';
  const settingsHref = accountAiHref(returnTo, 'ask-ai');

  function rememberSelectionForSettings() {
    if (selection?.selectedText.trim()) stashPendingAiSelection(selection);
  }

  function push(entry: Omit<ChatEntry, 'id'>) {
    setEntries((list) => [...list, { ...entry, id: createChatEntryId() }]);
  }

  async function send(mode: AssistantMode, text?: string) {
    if (busy) return;
    const config = getActiveAiConfig();
    if (!config.connected || !config.provider) {
      push({ role: 'error', text: 'AI-провайдер не подключён. Настройте его в аккаунте.' });
      return;
    }
    const label =
      text?.trim() ||
      (mode === 'fix_lesson' ? 'Исправить урок' : QUICK_COMMANDS.find((item) => item.mode === mode)?.label) ||
      'Вопрос';
    const attached = selection ?? undefined;
    push({ role: 'user', text: label, quote: attached });
    setBusy(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const messages = buildAssistantMessages(
        mode,
        {
          courseTitle,
          lessonTitle: lesson.title,
          lessonType: TYPE_LABEL[lesson.type],
          lessonTypeCode: lesson.type,
          lessonContent: lesson.content,
          lessonEstimatedMinutes: lesson.estimated_minutes,
          lessonResources: lesson.resources,
          lessonQuiz: lesson.quiz,
          lessonSkills: lesson.skills,
          qualityNotes: mode === 'fix_lesson' ? qualityMessages(lesson) : undefined,
          selectedText: selection?.selectedText,
          notes: includeNotes ? notes : undefined,
        },
        mode === 'free_question' || mode === 'fix_lesson' ? text : undefined,
      );
      const result = await chatCompletion(
        { provider: config.provider, baseUrl: config.baseUrl, apiKey: config.apiKey },
        { model: config.model, messages, signal: controller.signal },
      );
      const tokens = result.usage?.totalTokens ?? 0;
      const modelLabel = result.model ?? model;
      setSpent((value) => ({ tokens: value.tokens + tokens, cost: value.cost + (result.usage?.cost ?? 0) }));

      if (mode === 'fix_lesson') {
        const parsed = parseLessonFixResponse(result.content, lesson);
        if (!parsed.ok) {
          const details = parsed.issues
            ?.slice(0, 4)
            .map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
            .join('\n');
          push({ role: 'error', text: details ? `${parsed.message}\n${details}` : parsed.message });
        } else {
          push({
            role: 'assistant',
            text: 'Предлагаю исправление урока. Проверьте изменения и примените его, если всё устраивает.',
            proposal: parsed.proposal,
            model: modelLabel,
            tokens,
          });
        }
        return;
      }

      push({ role: 'assistant', text: result.content.trim() || 'Пустой ответ.', model: modelLabel, tokens });
    } catch (error) {
      if (controller.signal.aborted) push({ role: 'error', text: 'Запрос остановлен.' });
      else push({ role: 'error', text: classifyAssistantError(error, navigator.onLine) });
    } finally {
      controllerRef.current = null;
      setBusy(false);
    }
  }

  function submitQuestion() {
    const text = question.trim();
    if (!text || busy) return;
    setQuestion('');
    void send('free_question', text);
  }

  function submitFix() {
    if (busy) return;
    const text = question.trim();
    setQuestion('');
    void send('fix_lesson', text || undefined);
  }

  function applyProposal(entryId: string) {
    const entry = entries.find((item) => item.id === entryId);
    if (!entry?.proposal || entry.proposal.status !== 'pending') return;
    onApplyLesson(entry.proposal.patch);
    setEntries((list) =>
      list.map((item) =>
        item.id === entryId && item.proposal
          ? { ...item, proposal: { ...item.proposal, status: 'applied' } }
          : item,
      ),
    );
  }

  function rejectProposal(entryId: string) {
    setEntries((list) =>
      list.map((item) =>
        item.id === entryId && item.proposal && item.proposal.status === 'pending'
          ? { ...item, proposal: { ...item.proposal, status: 'rejected' } }
          : item,
      ),
    );
  }

  function clearHistory() {
    setEntries([]);
    clearChatEntries(chatStorageKey, chatKey);
  }

  return (
    <aside
      aria-label="AI-ассистент"
      className="fixed bottom-0 right-0 top-11 z-40 flex w-full flex-col overflow-hidden border-l border-line bg-surface text-[13px] sm:w-96"
    >
      <header className="shrink-0 border-b border-line px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate font-medium text-ink">AI-ассистент</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Свернуть панель AI-ассистента"
            className="rounded-md px-2 py-1 text-xs text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Свернуть
          </button>
        </div>
        <p className="mt-0.5 truncate text-[11px] text-muted">«{lesson.title}»</p>
        {hasKey && provider && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span>
              {provider.label} · {model}
            </span>
            <a
              href={settingsHref}
              onClick={rememberSelectionForSettings}
              className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Изменить
            </a>
            <span>
              потрачено {spent.tokens.toLocaleString('ru-RU')} ток.
              {spent.cost > 0 ? ` · $${spent.cost.toFixed(4)}` : ''}
            </span>
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!hasKey ? (
          <div className="rounded-lg bg-accent-soft p-3">
            <p className="font-medium text-ink">Подключите AI-провайдера</p>
            <p className="mt-1 leading-relaxed text-muted">
              После настройки в аккаунте ассистент сможет объяснять материал, давать подсказки и
              проверять понимание.
            </p>
            <a
              href={settingsHref}
              onClick={rememberSelectionForSettings}
              className="mt-2 inline-flex min-h-11 items-center font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Настроить AI
            </a>
          </div>
        ) : (
          <>
            {entries.length === 0 && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_COMMANDS.map((item) => (
                  <button
                    key={item.mode}
                    type="button"
                    disabled={busy || !online}
                    onClick={() => void send(item.mode)}
                    className="rounded-full border border-line px-2.5 py-1 text-[11px] transition hover:border-accent/40 disabled:opacity-50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            <div aria-live="polite" className="space-y-3">
              {entries.map((entry) =>
                entry.role === 'user' ? (
                  <div key={entry.id} className="ml-8 space-y-1">
                    {entry.quote && (
                      <FragmentQuote
                        selection={entry.quote}
                        lessonTitle={lesson.title}
                        onJump={onJumpToSelection}
                      />
                    )}
                    <div className="rounded-2xl rounded-br-md bg-accent-soft px-3 py-2 text-ink">
                      {entry.text}
                    </div>
                  </div>
                ) : entry.role === 'error' ? (
                  <div key={entry.id} className="rounded-lg border border-danger/30 px-3 py-2 text-danger">
                    {entry.text}
                  </div>
                ) : (
                  <div key={entry.id} className="mr-4">
                    <Markdown source={entry.text} className="assistant-prose" />
                    {entry.proposal && (
                      <div className="mt-2 space-y-2 rounded-xl border border-accent/25 bg-accent-soft/25 p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="text-xs font-medium text-ink">Предложение исправления</p>
                          {entry.proposal.changed.length > 0 && (
                            <span className="text-[10px] text-muted">
                              Меняется: {entry.proposal.changed.join(', ')}
                            </span>
                          )}
                        </div>
                        {entry.proposal.warnings.length > 0 && (
                          <div className="rounded-lg border border-line bg-paper/70 px-2.5 py-2 text-[11px] leading-relaxed text-muted">
                            <p className="font-medium text-ink">Остались замечания:</p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4">
                              {entry.proposal.warnings.slice(0, 5).map((warning, index) => (
                                <li key={`${index}-${warning}`}>{warning}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <details className="rounded-lg border border-line bg-paper/60">
                          <summary className="cursor-pointer select-none px-2.5 py-2 text-[11px] font-medium text-ink">
                            Посмотреть новый текст урока
                          </summary>
                          <div className="max-h-64 overflow-y-auto border-t border-line px-3 py-2">
                            <Markdown
                              source={entry.proposal.patch.content}
                              className="assistant-prose"
                            />
                          </div>
                        </details>
                        {entry.proposal.status === 'pending' ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => applyProposal(entry.id)}
                              className="inline-flex min-h-9 items-center rounded-full bg-accent px-3 py-1 text-[11px] font-medium text-on-accent transition hover:bg-accent-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                            >
                              Применить исправление
                            </button>
                            <button
                              type="button"
                              onClick={() => rejectProposal(entry.id)}
                              className="inline-flex min-h-9 items-center rounded-full border border-line px-3 py-1 text-[11px] text-muted transition hover:border-accent/40 hover:text-ink"
                            >
                              Отклонить
                            </button>
                          </div>
                        ) : (
                          <p role="status" className="text-[11px] font-medium text-accent">
                            {entry.proposal.status === 'applied'
                              ? 'Исправление применено'
                              : 'Исправление отклонено'}
                          </p>
                        )}
                      </div>
                    )}
                    {entry.model && (
                      <p className="mt-1 text-[10px] text-muted">
                        {entry.model}
                        {entry.tokens ? ` · ${entry.tokens} ток.` : ''}
                      </p>
                    )}
                  </div>
                ),
              )}
              {busy && <p className="text-[11px] text-muted">Отвечает…</p>}
            </div>
          </>
        )}
      </div>

      {hasKey && (
        <div className="shrink-0 border-t border-line px-3 py-3">
          <div
            aria-label={`AI видит: ${sent.join(', ')}`}
            className="mb-2 rounded-lg border border-line bg-paper px-2.5 py-2 text-[11px] text-muted"
          >
            <p className="font-medium text-ink">AI видит:</p>
            <ul className="mt-1 space-y-0.5">
              <li>✓ текущий урок</li>
              <li>{hasSelection ? '✓ выделенный фрагмент' : '☐ выделенный фрагмент, если он выбран'}</li>
              <li>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={includeNotes}
                    onChange={(event) => setIncludeNotes(event.target.checked)}
                  />
                  мои заметки
                </label>
              </li>
              <li>☐ весь курс</li>
            </ul>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
              <span>Курс целиком не отправляется.</span>
              {hasSelection && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  убрать выделенный фрагмент
                </button>
              )}
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={clearHistory}
                  className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  Очистить историю
                </button>
              )}
            </div>
          </div>
          {selection && selection.selectedText.trim() && (
            <FragmentQuote
              selection={selection}
              lessonTitle={lesson.title}
              onJump={onJumpToSelection}
              onClear={onClearSelection}
              className="mb-2"
            />
          )}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={submitFix}
              disabled={busy || !online}
              title="Найти и исправить недочёты урока; можно описать правку в сообщении"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft/40 px-3 py-1.5 text-[11px] font-medium text-accent transition hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              Исправить урок
            </button>
            <span className="text-[10px] leading-tight text-muted">
              Можно описать, что исправить, в сообщении
            </span>
          </div>
          <form
            className="flex items-end gap-2 rounded-2xl border border-line bg-paper px-3 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              submitQuestion();
            }}
          >
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  submitQuestion();
                }
              }}
              disabled={busy || !online}
              rows={1}
              placeholder="Сообщение"
              aria-label="Вопрос ассистенту"
              className="max-h-32 min-h-6 flex-1 resize-none bg-transparent py-1 text-[13px] text-ink placeholder:text-subtle focus:outline-none"
            />
            {busy ? (
              <button type="button" onClick={() => controllerRef.current?.abort()} className="rounded-full border border-line px-3 py-1 text-[11px]">
                Стоп
              </button>
            ) : (
              <button
                type="submit"
                disabled={!question.trim() || !online}
                aria-label="Отправить"
                className="rounded-full bg-accent px-3 py-1 text-[11px] font-medium text-on-accent disabled:opacity-40"
              >
                Отправить
              </button>
            )}
          </form>
          {!online && (
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              AI недоступен без подключения к провайдеру. Курс и заметки по-прежнему доступны.
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
