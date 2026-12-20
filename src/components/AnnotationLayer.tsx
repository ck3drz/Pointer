import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  createAnnotation,
  MAX_NOTE_CHARS,
  MIN_SELECTION_CHARS,
  overlappingHighlights,
  removeAnnotation,
  updateNote,
  type TextAnnotation,
} from '../lib/annotations';
import { applyAnnotationMarks, describeSelection, type SelectionInfo } from '../lib/annotationDom';

type Panel =
  | { kind: 'note'; selection: SelectionInfo; existing?: TextAnnotation }
  | { kind: 'view'; annotation: TextAnnotation };

const btn =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-3 py-2 text-xs text-ink shadow-sm transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/**
 * Выделение фрагментов урока: панель действий над выделением, заметки и подсветка.
 * Данные лежат в прогрессе курса и синхронизируются вместе с ним.
 */
export function AnnotationLayer({
  wrapperRef,
  lessonKey,
  annotations,
  onChange,
  onAskAi,
}: {
  wrapperRef: RefObject<HTMLDivElement | null>;
  lessonKey: string;
  annotations: TextAnnotation[];
  onChange: (next: TextAnnotation[]) => void;
  onAskAi: (selection: SelectionInfo) => void;
}) {
  const [toolbar, setToolbar] = useState<{
    top: number;
    left: number;
    selection: SelectionInfo;
    highlightIds?: string[];
  } | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [draft, setDraft] = useState('');
  const [unresolved, setUnresolved] = useState(0);
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;

  function proseRoot(): HTMLElement | null {
    return wrapperRef.current?.querySelector<HTMLElement>('.course-prose') ?? null;
  }

  // Подсветка накладывается после каждого изменения списка аннотаций.
  useEffect(() => {
    const root = proseRoot();
    if (!root) return;
    const unresolvedCount = applyAnnotationMarks(root, annotations, (annotation) => {
      const mark = document.createElement('mark');
      mark.className = 'annotation-highlight';
      mark.dataset.annotationId = annotation.id;
      return mark;
    });
    setUnresolved(unresolvedCount);
  }, [annotations, wrapperRef]);

  // Выделение: панель действий показывается, когда выделен текст внутри одного блока урока.
  useEffect(() => {
    function highlightIdsFor(info: SelectionInfo): string[] {
      return overlappingHighlights(annotationsRef.current, lessonKey, info).map((item) => item.id);
    }
    function readSelection(point?: { x: number; y: number }) {
      const root = proseRoot();
      const selection = window.getSelection();
      if (!root || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
        return;
      }
      const range = selection.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) return;
      const info = describeSelection(root, range);
      if (!info || info.selectedText.trim().length < MIN_SELECTION_CHARS) {
        setToolbar(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      const highlightIds = highlightIdsFor(info);
      setToolbar({
        top: point ? point.y : rect.top - 44,
        left: point ? point.x : rect.left + rect.width / 2,
        selection: info,
        ...(highlightIds.length > 0 ? { highlightIds } : {}),
      });
    }
    function onMouseUp() {
      requestAnimationFrame(() => readSelection());
    }
    function onContextMenu(event: MouseEvent) {
      const root = proseRoot();
      const target = event.target as Element | null;
      if (!root || !target || !root.contains(target)) return;

      const selection = window.getSelection();
      if (
        selection &&
        !selection.isCollapsed &&
        selection.rangeCount > 0 &&
        root.contains(selection.getRangeAt(0).commonAncestorContainer)
      ) {
        event.preventDefault();
        readSelection({ x: event.clientX, y: event.clientY });
        return;
      }

      const mark = target.closest?.('mark[data-annotation-id]') as HTMLElement | null;
      const annotation = mark
        ? annotationsRef.current.find((item) => item.id === mark.dataset.annotationId)
        : undefined;
      if (annotation?.type === 'highlight') {
        // Текст уже подсвечен: без обычного выделения показываем меню с удалением подсветки.
        event.preventDefault();
        setToolbar({
          top: event.clientY,
          left: event.clientX,
          selection: {
            blockIndex: annotation.blockIndex,
            startOffset: annotation.startOffset,
            endOffset: annotation.endOffset,
            selectedText: annotation.selectedText,
          },
          highlightIds: [annotation.id],
        });
      }
      // В остальных случаях без выделения оставляем меню браузера.
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setToolbar(null);
        setPanel(null);
      }
    }
    function onClick(event: MouseEvent) {
      const root = proseRoot();
      const target = event.target as HTMLElement;
      const mark = target.closest?.('mark[data-annotation-id]') as HTMLElement | null;
      if (!root || !mark || !root.contains(mark)) return;
      const annotation = annotationsRef.current.find((item) => item.id === mark.dataset.annotationId);
      if (annotation) setPanel({ kind: 'view', annotation });
    }
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('touchend', onMouseUp);
    document.addEventListener('keyup', onMouseUp);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('touchend', onMouseUp);
      document.removeEventListener('keyup', onMouseUp);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onClick);
    };
    // proseRoot читает актуальный wrapperRef, поэтому список зависимостей пустой.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearBrowserSelection() {
    window.getSelection()?.removeAllRanges();
    setToolbar(null);
  }

  function copySelection(selection: SelectionInfo) {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(selection.selectedText).catch(() => {});
  }

  function removeHighlights(ids: string[]) {
    if (ids.length === 0) return;
    onChange(annotations.filter((item) => !ids.includes(item.id)));
    setPanel((current) =>
      current?.kind === 'view' && ids.includes(current.annotation.id) ? null : current,
    );
    clearBrowserSelection();
  }

  function highlightSelection(selection: SelectionInfo) {
    onChange([
      ...annotations,
      createAnnotation({
        lessonKey,
        blockIndex: selection.blockIndex,
        selectedText: selection.selectedText,
        startOffset: selection.startOffset,
        endOffset: selection.endOffset,
        type: 'highlight',
      }),
    ]);
    clearBrowserSelection();
  }

  function openNote(selection: SelectionInfo) {
    setDraft('');
    setPanel({ kind: 'note', selection });
    clearBrowserSelection();
  }

  function saveNote() {
    if (!panel || panel.kind !== 'note') return;
    const text = draft.trim();
    if (!text) return;
    if (panel.existing) {
      onChange(annotations.map((item) => (item.id === panel.existing?.id ? updateNote(item, text) : item)));
    } else {
      const { selection } = panel;
      onChange([
        ...annotations,
        createAnnotation({
          lessonKey,
          blockIndex: selection.blockIndex,
          selectedText: selection.selectedText,
          startOffset: selection.startOffset,
          endOffset: selection.endOffset,
          type: 'note',
          noteText: text.slice(0, MAX_NOTE_CHARS),
        }),
      ]);
    }
    setPanel(null);
  }

  const lessonAnnotations = annotations.filter((item) => item.lessonKey === lessonKey);
  const noteCount = lessonAnnotations.filter((item) => item.type === 'note').length;

  return (
    <>
      {toolbar && (
        <div
          role="toolbar"
          aria-label="Действия с выделенным текстом"
          className="fixed z-50 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap justify-center gap-1.5 rounded-2xl border border-line bg-surface p-1 shadow-lg"
          style={{ top: Math.max(toolbar.top, 8), left: toolbar.left }}
        >
          <button type="button" className={btn} aria-label="Спросить AI по выделенному тексту" onClick={() => { onAskAi(toolbar.selection); clearBrowserSelection(); }}>
            Спросить AI
          </button>
          <button type="button" className={btn} aria-label="Добавить заметку к выделенному тексту" onClick={() => openNote(toolbar.selection)}>
            Добавить заметку
          </button>
          <button type="button" className={btn} aria-label="Выделить цветом" onClick={() => highlightSelection(toolbar.selection)}>
            Выделить цветом
          </button>
          <button
            type="button"
            className={btn}
            aria-label="Копировать выделенный текст"
            onClick={() => {
              copySelection(toolbar.selection);
              clearBrowserSelection();
            }}
          >
            Копировать
          </button>
          {toolbar.highlightIds && toolbar.highlightIds.length > 0 && (
            <button
              type="button"
              className={btn}
              aria-label="Убрать выделение"
              onClick={() => removeHighlights(toolbar.highlightIds ?? [])}
            >
              Убрать выделение
            </button>
          )}
        </div>
      )}

      {panel?.kind === 'note' && (
        <section aria-label="Заметка к фрагменту" className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm">
          <p className="text-xs text-muted">Заметка к выделению</p>
          <blockquote className="mt-1 border-l-2 border-accent/40 pl-3 text-muted">{panel.selection.selectedText}</blockquote>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={MAX_NOTE_CHARS}
            rows={3}
            placeholder="Введите заметку"
            aria-label="Текст заметки"
            className="mt-3 w-full rounded-lg border border-line bg-paper px-3 py-2 text-ink placeholder:text-subtle"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setPanel(null)} className="rounded-lg px-3 py-1.5 text-xs text-muted hover:text-ink">
              Отмена
            </button>
            <button type="button" onClick={saveNote} disabled={!draft.trim()} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-on-accent disabled:opacity-50">
              Сохранить
            </button>
          </div>
        </section>
      )}

      {panel?.kind === 'view' && (
        <section aria-label="Аннотация" className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm">
          <blockquote className="border-l-2 border-accent/40 pl-3 text-muted">{panel.annotation.selectedText}</blockquote>
          {panel.annotation.type === 'note' && <p className="mt-3 whitespace-pre-wrap text-ink">{panel.annotation.noteText}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={() => { setDraft(panel.annotation.noteText ?? ''); setPanel({ kind: 'note', selection: { blockIndex: panel.annotation.blockIndex, startOffset: panel.annotation.startOffset, endOffset: panel.annotation.endOffset, selectedText: panel.annotation.selectedText }, existing: panel.annotation }); }}>
              Редактировать
            </button>
            <button type="button" className={btn} onClick={() => onAskAi({ blockIndex: panel.annotation.blockIndex, startOffset: panel.annotation.startOffset, endOffset: panel.annotation.endOffset, selectedText: panel.annotation.selectedText })}>
              Спросить AI по выделению
            </button>
            <button type="button" className={btn} onClick={() => { onChange(removeAnnotation(annotations, panel.annotation.id)); setPanel(null); }}>
              {panel.annotation.type === 'highlight' ? 'Убрать выделение' : 'Удалить'}
            </button>
            <button type="button" className="rounded-lg px-3 py-1.5 text-xs text-muted hover:text-ink" onClick={() => setPanel(null)}>
              Закрыть
            </button>
          </div>
        </section>
      )}

      {(lessonAnnotations.length > 0 || unresolved > 0) && (
        <p className="mt-3 text-xs text-muted">
          Аннотации · {lessonAnnotations.length}
          {noteCount > 0 ? ` · заметок ${noteCount}` : ''}
          {unresolved > 0 ? ` · не удалось привязать: ${unresolved}. Текст урока изменился.` : ''}
        </p>
      )}
    </>
  );
}
