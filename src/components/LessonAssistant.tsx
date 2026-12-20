import { useEffect, useRef, useState } from 'react';
import { chatCompletion } from '../lib/aiApi';
import { getAiProvider } from '../lib/aiProviders';
import { loadAiSettings, resolvedModel, saveAiSettings, type AiSettings } from '../lib/aiSettings';
import {
  buildAssistantMessages,
  classifyAssistantError,
  describeSentContext,
  quotePreview,
  QUICK_COMMANDS,
  type AssistantMode,
  type AssistantSelection,
} from '../lib/assistant';
import { useOnline } from '../lib/useOnline';
import {
  clearChatEntries,
  createChatEntryId,
  loadChatEntries,
  saveChatEntries,
  type ChatEntry,
} from '../lib/assistantChat';
import { Markdown } from './Markdown';
import { CloseIcon } from './Icons';

interface Spent {
  tokens: number;
  cost: number;
}

/** Цитата выделенного фрагмента в духе ответа в мессенджере: источник, превью и крестик. */
function SelectionQuote({
  selection,
  lessonTitle,
  onJump,
  onClear,
  className = '',
}: {
  selection: AssistantSelection;
  lessonTitle: string;
  onJump: (selection: AssistantSelection) => void;
  onClear?: () => void;
  className?: string;
}) {
  return (
    <div
      className={`flex items-stretch gap-2 rounded-lg border-l-2 border-accent bg-paper py-1.5 pl-2.5 pr-1 ${className}`}
    >
      <button
        type="button"
        onClick={() => onJump(selection)}
        title="Перейти к фрагменту в уроке"
        className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      >
        <span className="block truncate text-[11px] font-medium leading-tight text-accent">
          Фрагмент урока · {lessonTitle}
        </span>
        <span className="mt-0.5 block truncate text-[13px] leading-snug text-ink">
          {quotePreview(selection.selectedText)}
        </span>
      </button>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Убрать выделение"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center self-center rounded-md text-muted transition hover:bg-accent-soft hover:text-ink"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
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
}: {
  courseTitle: string;
  lesson: { title: string; type: string; content: string };
  selection: AssistantSelection | null;
  notes: string;
  chatStorageKey: string;
  chatKey: string;
  onClose: () => void;
  onClearSelection: () => void;
  onJumpToSelection: (selection: AssistantSelection) => void;
}) {
  const online = useOnline();
  const [settings, setSettings] = useState<AiSettings>(() => loadAiSettings());
  const [includeNotes, setIncludeNotes] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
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

  const provider = getAiProvider(settings.provider);
  const model = resolvedModel(settings);
  const hasKey = Boolean(settings.apiKey.trim());
  const hasSelection = Boolean(selection?.selectedText.trim());
  const sent = describeSentContext({ hasSelection, includeNotes });

  function push(entry: Omit<ChatEntry, 'id'>) {
    setEntries((list) => [...list, { ...entry, id: createChatEntryId() }]);
  }

  function changeModel(next: string) {
    const updated = { ...settings, model: next };
    setSettings(updated);
    saveAiSettings(updated);
  }

  async function send(mode: AssistantMode, text?: string) {
    if (busy) return;
    const label = text?.trim() || QUICK_COMMANDS.find((item) => item.mode === mode)?.label || 'Вопрос';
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
          lessonType: lesson.type,
          lessonContent: lesson.content,
          selectedText: selection?.selectedText,
          notes: includeNotes ? notes : undefined,
        },
        mode === 'free_question' ? text : undefined,
      );
      const result = await chatCompletion(
        { provider: settings.provider, baseUrl: settings.baseUrl, apiKey: settings.apiKey },
        { model, messages, signal: controller.signal },
      );
      const tokens = result.usage?.totalTokens ?? 0;
      setSpent((value) => ({ tokens: value.tokens + tokens, cost: value.cost + (result.usage?.cost ?? 0) }));
      push({ role: 'assistant', text: result.content.trim() || 'Пустой ответ.', model: result.model ?? model, tokens });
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
            className="rounded-md px-2 py-1 text-xs text-muted hover:text-ink"
          >
            Свернуть
          </button>
        </div>
        <p className="mt-0.5 truncate text-[11px] text-muted">«{lesson.title}»</p>
        {hasKey && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <label className="flex items-center gap-1.5">
              <span className="sr-only">Модель</span>
              <select
                value={model}
                disabled={busy}
                onChange={(event) => changeModel(event.target.value)}
                className="max-w-[12rem] rounded-md border border-line bg-paper px-1.5 py-0.5 text-[11px] text-ink"
              >
                {Array.from(new Set([model, ...provider.models])).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <span>
              {provider.label} · потрачено {spent.tokens.toLocaleString('ru-RU')} ток.
              {spent.cost > 0 ? ` · $${spent.cost.toFixed(4)}` : ''}
            </span>
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!hasKey ? (
          <div className="rounded-lg bg-accent-soft p-3">
            <p className="font-medium text-ink">Подключите своего AI-провайдера</p>
            <p className="mt-1 text-muted">Ключ хранится в этом браузере и не передаётся сервису.</p>
            <a href="#/ai" className="mt-2 inline-block text-accent hover:underline">
              Подключить ключ
            </a>
            <p className="mt-2 text-[11px] text-muted">Не вводите ключ на общем компьютере.</p>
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
                      <SelectionQuote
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
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span>
              {hasSelection
                ? 'AI видит текущий урок и выделенный фрагмент.'
                : 'AI видит текущий урок.'}
            </span>
            <button
              type="button"
              aria-expanded={contextOpen}
              onClick={() => setContextOpen((value) => !value)}
              className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Изменить контекст
            </button>
            {entries.length > 0 && (
              <button type="button" onClick={clearHistory} className="text-accent hover:underline">
                Очистить историю
              </button>
            )}
          </div>
          {contextOpen && (
            <div className="mb-2 space-y-1.5 rounded-lg border border-line bg-paper px-2.5 py-2 text-[11px] text-muted">
              <p>AI видит: {sent.join(', ')}.</p>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={includeNotes}
                  onChange={(event) => setIncludeNotes(event.target.checked)}
                />
                добавить мои заметки к уроку
              </label>
              {hasSelection && (
                <button type="button" onClick={onClearSelection} className="text-accent hover:underline">
                  убрать выделенный фрагмент
                </button>
              )}
              <p className="text-[10px] leading-relaxed">
                Курс целиком не отправляется — только текущий урок и то, что выбрано выше.
              </p>
            </div>
          )}
          {selection && selection.selectedText.trim() && (
            <SelectionQuote
              selection={selection}
              lessonTitle={lesson.title}
              onJump={onJumpToSelection}
              onClear={onClearSelection}
              className="mb-2"
            />
          )}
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
          {!online && <p className="mt-2 text-[11px] text-muted">Нет сети: ассистент недоступен, курс и заметки доступны.</p>}
        </div>
      )}
    </aside>
  );
}
