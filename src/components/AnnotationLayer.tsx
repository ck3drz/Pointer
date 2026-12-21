import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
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
import { FragmentQuote } from './FragmentQuote';
import { CloseIcon } from './Icons';

type Panel =
  | { kind: 'note'; selection: SelectionInfo; existing?: TextAnnotation }
  | { kind: 'view'; annotation: TextAnnotation };

const btn =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-3 py-2 text-xs text-ink shadow-sm transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

function annotationNumber(annotations: TextAnnotation[], annotation: TextAnnotation): number | undefined {
  if (annotation.type !== 'note') return undefined;
  const ordered = annotations
    .filter((item) => item.type === 'note' && item.lessonKey === annotation.lessonKey)
    .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id));
  const index = ordered.findIndex((item) => item.id === annotation.id);
  return index === -1 ? undefined : index + 1;
}

/**
 * Выделение фрагментов урока: панель действий, заметки, подсветка и сноски [N].
 * Данные лежат в прогрессе курса и синхронизируются вместе с ним.
 */
export function AnnotationLayer({
  wrapperRef,
  lessonKey,
  lessonTitle,
  annotations,
  onChange,
  onAskAi,
}: {
  wrapperRef: RefObject<HTMLDivElement | null>;
  lessonKey: string;
  lessonTitle: string;
  annotations: TextAnnotation[];
  onChange: (next: TextAnnotation[]) => void;
  onAskAi: (selection: SelectionInfo) => void;
}) {
  const [toolbar, setToolbar] = useState<{
    top: number;
    narrow: boolean;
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

  function isAnnotationUi(target: EventTarget | null): boolean {
    return target instanceof Element && Boolean(target.closest('[data-annotation-ui]'));
  }

  // Подсветка и сноски накладываются после каждого изменения списка аннотаций.
  useEffect(() => {
    const root = proseRoot();
    if (!root) return;
    const lessonAnnotations = annotations.filter((item) => item.lessonKey === lessonKey);
    const noteNumbers = new Map<string, number>();
    lessonAnnotations
      .filter((item) => item.type === 'note')
      .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
      .forEach((item, index) => noteNumbers.set(item.id, index + 1));

    const unresolvedCount = applyAnnotationMarks(root, lessonAnnotations, (annotation) => {
      const mark = document.createElement('mark');
      mark.className =
        annotation.type === 'note'
          ? 'annotation-highlight annotation-note'
          : 'annotation-highlight';
      mark.dataset.annotationId = annotation.id;
      const number = noteNumbers.get(annotation.id);
      if (number !== undefined) mark.dataset.footnote = `[${number}]`;
      mark.title = annotation.type === 'note' ? 'Открыть заметку к фрагменту' : 'Открыть аннотацию';
      return mark;
    });
    setUnresolved(unresolvedCount);
  }, [annotations, lessonKey, wrapperRef]);

  // Выделение: панель действий показывается, когда выделен текст внутри одного блока урока.
  useEffect(() => {
    let frame = 0;
    let selectionTimer = 0;
    let uiInteractionUntil = 0;

    function noteUiInteraction(event: Event) {
      if (isAnnotationUi(event.target)) uiInteractionUntil = Date.now() + 800;
    }

    function highlightIdsFor(info: SelectionInfo): string[] {
      return overlappingHighlights(annotationsRef.current, lessonKey, info).map((item) => item.id);
    }

    function readSelection() {
      const root = proseRoot();
      const selection = window.getSelection();
      if (!root || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
        if (Date.now() < uiInteractionUntil || isAnnotationUi(document.activeElement)) return;
        setToolbar(null);
        return;
      }
      const range = selection.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) {
        if (Date.now() < uiInteractionUntil) return;
        setToolbar(null);
        return;
      }
      const info = describeSelection(root, range);
      if (!info || info.selectedText.trim().length < MIN_SELECTION_CHARS) {
        if (Date.now() < uiInteractionUntil) return;
        setToolbar(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      const narrow =
        typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 639px)').matches;
      const viewportTop = rect.top - 64;
      const top = Math.min(Math.max(viewportTop, 8), Math.max(8, window.innerHeight - 140));
      const highlightIds = highlightIdsFor(info);
      setToolbar({
        top,
        narrow,
        selection: info,
        ...(highlightIds.length > 0 ? { highlightIds } : {}),
      });
    }

    function scheduleReadSelection(delay = 0) {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      if (selectionTimer) {
        window.clearTimeout(selectionTimer);
        selectionTimer = 0;
      }
      const run = () => {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          readSelection();
        });
      };
      if (delay > 0) {
        selectionTimer = window.setTimeout(() => {
          selectionTimer = 0;
          run();
        }, delay);
      } else {
        run();
      }
    }

    function onSelectionEvent(event: Event) {
      // Нажатие на кнопку панели или поля заметки не должно пересчитывать выделение:
      // иначе Safari на iOS успевает сбросить выделение до обработки click.
      if (isAnnotationUi(event.target)) {
        uiInteractionUntil = Date.now() + 800;
        return;
      }
      scheduleReadSelection();
    }

    function onSelectionChange() {
      // На телефоне выделение часто появляется уже после touchend/mouseup,
      // поэтому отдельно следим за selectionchange и не спешим скрывать панель.
      if (Date.now() < uiInteractionUntil) return;
      scheduleReadSelection(80);
    }

    function onContextMenu(event: MouseEvent) {
      if (isAnnotationUi(event.target)) return;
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
        readSelection();
        return;
      }

      const mark = target.closest?.('mark[data-annotation-id]') as HTMLElement | null;
      const annotation = mark
        ? annotationsRef.current.find((item) => item.id === mark.dataset.annotationId)
        : undefined;
      if (annotation?.type === 'highlight') {
        event.preventDefault();
        const rect = mark!.getBoundingClientRect();
        setToolbar({
          top: Math.min(Math.max(rect.top - 64, 8), Math.max(8, window.innerHeight - 140)),
          narrow:
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(max-width: 639px)').matches,
          selection: {
            blockIndex: annotation.blockIndex,
            startOffset: annotation.startOffset,
            endOffset: annotation.endOffset,
            selectedText: annotation.selectedText,
          },
          highlightIds: [annotation.id],
        });
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setToolbar(null);
        setPanel(null);
      }
    }

    function onClick(event: MouseEvent) {
      if (isAnnotationUi(event.target)) return;
      const root = proseRoot();
      const target = event.target as HTMLElement;
      const mark = target.closest?.('mark[data-annotation-id]') as HTMLElement | null;
      if (!root || !mark || !root.contains(mark)) return;
      const annotation = annotationsRef.current.find((item) => item.id === mark.dataset.annotationId);
      if (annotation) {
        setToolbar(null);
        setPanel({ kind: 'view', annotation });
      }
    }

    document.addEventListener('mouseup', onSelectionEvent);
    document.addEventListener('touchend', onSelectionEvent);
    document.addEventListener('keyup', onSelectionEvent);
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('pointerdown', noteUiInteraction, true);
    document.addEventListener('touchstart', noteUiInteraction, { capture: true, passive: true });
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('click', onClick);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (selectionTimer) window.clearTimeout(selectionTimer);
      document.removeEventListener('mouseup', onSelectionEvent);
      document.removeEventListener('touchend', onSelectionEvent);
      document.removeEventListener('keyup', onSelectionEvent);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('pointerdown', noteUiInteraction, true);
      document.removeEventListener('touchstart', noteUiInteraction, true);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onClick);
    };
    // proseRoot читает актуальный wrapperRef, поэтому список зависимостей пустой.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonKey]);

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

  function jumpToAnnotation(annotation: TextAnnotation) {
    const root = proseRoot();
    const mark = root?.querySelector<HTMLElement>(`mark[data-annotation-id="${annotation.id}"]`);
    if (mark) {
      mark.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      mark.focus?.({ preventScroll: true });
    }
    const isNarrow =
      typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 639px)').matches;
    if (isNarrow) setPanel(null);
  }

  function toSelection(annotation: TextAnnotation): SelectionInfo {
    return {
      blockIndex: annotation.blockIndex,
      startOffset: annotation.startOffset,
      endOffset: annotation.endOffset,
      selectedText: annotation.selectedText,
    };
  }

  const lessonAnnotations = annotations.filter((item) => item.lessonKey === lessonKey);
  const noteCount = lessonAnnotations.filter((item) => item.type === 'note').length;
  const activeNumber =
    panel?.kind === 'view' && panel.annotation.type === 'note'
      ? annotationNumber(annotations, panel.annotation)
      : undefined;

  const overlays =
    typeof document === 'undefined'
      ? null
      : createPortal(
          <>
            {toolbar && (
              <div
                className={`pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-2 ${
                  toolbar.narrow ? 'bottom-[calc(env(safe-area-inset-bottom)+0.75rem)]' : ''
                }`}
                style={toolbar.narrow ? undefined : { top: toolbar.top }}
              >
                <div
                  data-annotation-ui="true"
                  role="toolbar"
                  aria-label="Действия с выделенным текстом"
                  onMouseDown={(event) => event.preventDefault()}
                  className="pointer-events-auto flex max-w-full flex-wrap justify-center gap-1.5 rounded-2xl border border-line bg-surface p-1.5 shadow-lg [touch-action:manipulation] [-webkit-user-select:none] select-none"
                >
                  <button
                    type="button"
                    className={btn}
                    aria-label="Спросить AI по выделенному тексту"
                    onClick={() => {
                      onAskAi(toolbar.selection);
                      clearBrowserSelection();
                    }}
                  >
                    Спросить AI
                  </button>
                  <button
                    type="button"
                    className={btn}
                    aria-label="Добавить заметку к выделенному тексту"
                    onClick={() => openNote(toolbar.selection)}
                  >
                    Добавить заметку
                  </button>
                  <button
                    type="button"
                    className={btn}
                    aria-label="Выделить цветом"
                    onClick={() => highlightSelection(toolbar.selection)}
                  >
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
              </div>
            )}

            {panel && (
              <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
                <section
                  data-annotation-ui="true"
                  role="dialog"
                  aria-modal="false"
                  aria-label={panel.kind === 'note' ? 'Заметка к фрагменту' : 'Аннотация'}
                  className="pointer-events-auto max-h-[72vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4 text-sm shadow-xl"
                >
                  {panel.kind === 'note' && (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs text-muted">Заметка к выделению</p>
                        <button
                          type="button"
                          onClick={() => setPanel(null)}
                          aria-label="Закрыть заметку"
                          className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                        >
                          <CloseIcon className="h-4 w-4" />
                        </button>
                      </div>
                      <FragmentQuote
                        selection={panel.selection}
                        lessonTitle={lessonTitle}
                        number={
                          panel.existing
                            ? annotationNumber(annotations, panel.existing)
                            : noteCount + 1
                        }
                        onJump={() => {
                          if (panel.existing) jumpToAnnotation(panel.existing);
                          else {
                            const root = proseRoot();
                            const blocks = root ? Array.from(root.children) : [];
                            const block = blocks[panel.selection.blockIndex];
                            block?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
                            setPanel(null);
                          }
                        }}
                        className="mt-2"
                      />
                      <textarea
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        maxLength={MAX_NOTE_CHARS}
                        rows={4}
                        placeholder="Введите заметку"
                        aria-label="Текст заметки"
                        autoFocus
                        className="mt-3 w-full rounded-lg border border-line bg-paper px-3 py-2 text-ink placeholder:text-subtle focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
                      />
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPanel(null)}
                          className="min-h-11 rounded-lg px-3 py-1.5 text-xs text-muted hover:text-ink"
                        >
                          Отмена
                        </button>
                        <button
                          type="button"
                          onClick={saveNote}
                          disabled={!draft.trim()}
                          className="min-h-11 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-on-accent disabled:opacity-50"
                        >
                          Сохранить
                        </button>
                      </div>
                    </>
                  )}

                  {panel.kind === 'view' && (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs text-muted">
                          {panel.annotation.type === 'note' ? 'Заметка к фрагменту' : 'Выделение'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setPanel(null)}
                          aria-label="Закрыть аннотацию"
                          className="-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                        >
                          <CloseIcon className="h-4 w-4" />
                        </button>
                      </div>
                      <FragmentQuote
                        selection={toSelection(panel.annotation)}
                        lessonTitle={lessonTitle}
                        number={activeNumber}
                        onJump={() => jumpToAnnotation(panel.annotation)}
                        className="mt-2"
                      />
                      {panel.annotation.type === 'note' && (
                        <p className="mt-3 whitespace-pre-wrap text-ink">{panel.annotation.noteText}</p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {panel.annotation.type === 'note' && (
                          <button
                            type="button"
                            className={btn}
                            onClick={() => {
                              setDraft(panel.annotation.noteText ?? '');
                              setPanel({
                                kind: 'note',
                                selection: toSelection(panel.annotation),
                                existing: panel.annotation,
                              });
                            }}
                          >
                            Редактировать
                          </button>
                        )}
                        <button
                          type="button"
                          className={btn}
                          onClick={() => {
                            onAskAi(toSelection(panel.annotation));
                            setPanel(null);
                          }}
                        >
                          Спросить AI по выделению
                        </button>
                        <button
                          type="button"
                          className={btn}
                          onClick={() => {
                            onChange(removeAnnotation(annotations, panel.annotation.id));
                            setPanel(null);
                          }}
                        >
                          {panel.annotation.type === 'highlight' ? 'Убрать выделение' : 'Удалить'}
                        </button>
                      </div>
                    </>
                  )}
                </section>
              </div>
            )}
          </>,
          document.body,
        );

  return (
    <>
      {overlays}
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
