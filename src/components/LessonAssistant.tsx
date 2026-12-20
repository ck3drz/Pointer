import { useRef, useState } from 'react';
import { chatCompletion } from '../lib/aiApi';
import { loadAiSettings, resolvedModel } from '../lib/aiSettings';
import {
  buildAssistantMessages,
  classifyAssistantError,
  describeSentContext,
  QUICK_COMMANDS,
  type AssistantMode,
} from '../lib/assistant';
import { useOnline } from '../lib/useOnline';

interface Entry {
  id: number;
  role: 'user' | 'assistant' | 'error';
  text: string;
}

/** Контекстный ассистент урока. Работает только по текущему уроку и явно выбранным данным. */
export function LessonAssistant({
  courseTitle,
  lesson,
  selectedText,
  notes,
  onClose,
}: {
  courseTitle: string;
  lesson: { title: string; type: string; content: string };
  selectedText: string;
  notes: string;
  onClose: () => void;
}) {
  const online = useOnline();
  const [settings] = useState(() => loadAiSettings());
  const [includeNotes, setIncludeNotes] = useState(false);
  const [selection, setSelection] = useState(selectedText);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const controllerRef = useRef<AbortController | null>(null);

  const hasKey = Boolean(settings.apiKey.trim());
  const sent = describeSentContext({ hasSelection: Boolean(selection.trim()), includeNotes });

  function push(role: Entry['role'], text: string) {
    setEntries((list) => [...list, { id: nextId.current++, role, text }]);
  }

  async function send(mode: AssistantMode, text?: string) {
    if (busy) return;
    const label = text?.trim() || QUICK_COMMANDS.find((item) => item.mode === mode)?.label || 'Вопрос';
    push('user', label);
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
          selectedText: selection,
          notes: includeNotes ? notes : undefined,
        },
        mode === 'free_question' ? text : undefined,
      );
      const result = await chatCompletion(
        { provider: settings.provider, baseUrl: settings.baseUrl, apiKey: settings.apiKey },
        { model: resolvedModel(settings), messages, signal: controller.signal },
      );
      push('assistant', result.content.trim() || 'Пустой ответ.');
    } catch (error) {
      if (controller.signal.aborted) push('error', 'Запрос остановлен.');
      else push('error', classifyAssistantError(error, navigator.onLine));
    } finally {
      controllerRef.current = null;
      setBusy(false);
    }
  }

  function cancel() {
    controllerRef.current?.abort();
  }

  return (
    <aside aria-label="AI-ассистент" className="fixed bottom-0 right-0 top-11 z-40 flex w-full flex-col border-l border-line bg-surface p-5 text-sm sm:w-96">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted">Вы спрашиваете по уроку</p>
          <p className="mt-0.5 font-medium text-ink">«{lesson.title}»</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Свернуть панель AI-ассистента" className="rounded-lg px-2 py-1 text-xs text-muted hover:text-ink">
          Свернуть
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
      {!hasKey ? (
        <div className="mt-4 rounded-lg bg-accent-soft p-4">
          <p className="font-medium text-ink">Подключите своего AI-провайдера</p>
          <p className="mt-1 text-muted">
            Поинтер использует ваш API-ключ. Ключ хранится в этом браузере и не передаётся сервису.
          </p>
          <a href="#/ai" className="mt-3 inline-block text-accent hover:underline">
            Подключить ключ
          </a>
          <p className="mt-3 text-xs text-muted">Ключ хранится локально в этом браузере. Не вводите его на общем компьютере.</p>
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-2 rounded-lg border border-line p-3">
            <p className="text-xs text-muted">AI увидит:</p>
            <ul className="space-y-1 text-xs text-ink">
              {sent.map((item) => (
                <li key={item}>✓ {item}</li>
              ))}
            </ul>
            {selection.trim() && (
              <div className="rounded-md bg-paper px-2.5 py-2 text-xs text-muted">
                <span className="text-ink">Выделено:</span> {selection.slice(0, 160)}
                {selection.length > 160 ? '…' : ''}{' '}
                <button type="button" onClick={() => setSelection('')} className="text-accent hover:underline">
                  Убрать
                </button>
              </div>
            )}
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
              Использовать мои заметки
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {QUICK_COMMANDS.map((item) => (
              <button
                key={item.mode}
                type="button"
                disabled={busy || !online}
                onClick={() => void send(item.mode)}
                className="rounded-full border border-line px-3 py-1.5 text-xs transition hover:border-accent/40 disabled:opacity-50"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div aria-live="polite" className="mt-4 space-y-3">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className={
                  entry.role === 'user'
                    ? 'ml-auto max-w-[85%] rounded-lg bg-accent-soft px-3 py-2 text-ink'
                    : entry.role === 'error'
                      ? 'rounded-lg border border-danger/30 px-3 py-2 text-danger'
                      : 'max-w-[92%] whitespace-pre-wrap rounded-lg border border-line px-3 py-2 text-ink'
                }
              >
                {entry.text}
              </div>
            ))}
            {busy && <p className="text-xs text-muted">Отвечает…</p>}
          </div>

          <form
            className="mt-4 flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const text = question.trim();
              if (!text || busy) return;
              setQuestion('');
              void send('free_question', text);
            }}
          >
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              disabled={busy || !online}
              rows={2}
              placeholder="Задайте вопрос по этому уроку"
              className="min-h-10 flex-1 resize-y rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-subtle"
              aria-label="Вопрос ассистенту"
            />
            {busy ? (
              <button type="button" onClick={cancel} className="rounded-lg border border-line px-3 py-2 text-xs">
                Остановить
              </button>
            ) : (
              <button
                type="submit"
                disabled={!question.trim() || !online}
                className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-on-accent disabled:opacity-50"
              >
                Спросить
              </button>
            )}
          </form>
          {!online && (
            <p className="mt-2 text-xs text-muted">
              AI недоступен без подключения к провайдеру. Курс и заметки по-прежнему доступны.
            </p>
          )}
        </>
      )}
      </div>
    </aside>
  );
}
