import { resolveAnnotation, type TextAnnotation } from './annotations';
import type { AssistantSelection } from './assistant';

/** Блок урока — прямой потомок отрисованного текста. Возвращает null, если выделение выходит за блок. */
function blockOf(root: HTMLElement, node: Node): Element | null {
  let current: Node | null = node;
  while (current && current.parentNode !== root) current = current.parentNode;
  return current instanceof Element ? current : null;
}

export interface SelectionInfo {
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  selectedText: string;
}

/** Описание выделения внутри одного блока урока; для выделения через несколько блоков — null. */
export function describeSelection(root: HTMLElement, range: Range): SelectionInfo | null {
  const startBlock = blockOf(root, range.startContainer);
  const endBlock = blockOf(root, range.endContainer);
  if (!startBlock || startBlock !== endBlock) return null;
  const selectedText = range.toString();
  if (!selectedText.trim()) return null;
  const before = document.createRange();
  before.selectNodeContents(startBlock);
  before.setEnd(range.startContainer, range.startOffset);
  const startOffset = before.toString().length;
  return {
    blockIndex: Array.from(root.children).indexOf(startBlock),
    startOffset,
    endOffset: startOffset + selectedText.length,
    selectedText,
  };
}

function textNodesIn(block: Element): Text[] {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  return nodes;
}

/** Оборачивает диапазон символов блока в элементы подсветки, не меняя порядок текста. */
function wrapRange(block: Element, start: number, end: number, makeMark: () => HTMLElement): void {
  const segments: { node: Text; from: number; to: number }[] = [];
  let position = 0;
  for (const node of textNodesIn(block)) {
    const length = node.data.length;
    const from = Math.max(start - position, 0);
    const to = Math.min(end - position, length);
    if (to > from) segments.push({ node, from, to });
    position += length;
  }
  for (const { node, from, to } of segments) {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    range.surroundContents(makeMark());
  }
}

function unwrapMark(mark: Element): void {
  const parent = mark.parentNode;
  if (!parent) return;
  while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
  parent.removeChild(mark);
  parent.normalize();
}

/** Снимает прошлую подсветку и накладывает аннотации заново. Фрагменты, которые нельзя найти, пропускаются. */
export function applyAnnotationMarks(
  root: HTMLElement,
  annotations: TextAnnotation[],
  makeMark: (annotation: TextAnnotation) => HTMLElement,
): number {
  root.querySelectorAll('mark[data-annotation-id]').forEach(unwrapMark);

  const blocks = Array.from(root.children);
  let unresolved = 0;
  for (const annotation of annotations) {
    const block = blocks[annotation.blockIndex];
    if (!block) {
      unresolved += 1;
      continue;
    }
    const anchor = resolveAnnotation(annotation, block.textContent ?? '');
    if (anchor.status === 'rebind') {
      unresolved += 1;
      continue;
    }
    wrapRange(block, anchor.startOffset, anchor.endOffset, () => makeMark(annotation));
  }
  return unresolved;
}

const JUMP_HIGHLIGHT_MS = 2600;
const jumpTimers = new WeakMap<HTMLElement, number>();

function clearJumpHighlights(root: HTMLElement): void {
  root.querySelectorAll('mark[data-jump-highlight]').forEach(unwrapMark);
}

/** Временно подсвечивает диапазон и возвращает созданные элементы подсветки. */
function markRange(block: Element, start: number, end: number): HTMLElement[] {
  const marks: HTMLElement[] = [];
  wrapRange(block, start, end, () => {
    const mark = document.createElement('mark');
    mark.className = 'annotation-highlight jump-highlight';
    mark.dataset.jumpHighlight = 'true';
    mark.tabIndex = -1;
    marks.push(mark);
    return mark;
  });
  return marks;
}

/**
 * Переход из цитаты в чате к выделенному фрагменту урока: прокручивает к нему,
 * временно подсвечивает и снимает подсветку. Сначала пробует точный якорь
 * (блок и смещения), затем ищет текст по блокам урока.
 */
export function jumpToSelection(root: HTMLElement, selection: AssistantSelection): boolean {
  const raw = selection.selectedText;
  const needle = raw.trim();
  if (!needle) return false;

  const previousTimer = jumpTimers.get(root);
  if (previousTimer !== undefined) {
    window.clearTimeout(previousTimer);
    jumpTimers.delete(root);
  }
  clearJumpHighlights(root);

  const blocks = Array.from(root.children);
  let block: Element | undefined;
  let start = -1;
  let end = -1;

  if (
    selection.blockIndex !== undefined &&
    selection.startOffset !== undefined &&
    selection.endOffset !== undefined
  ) {
    const candidate = blocks[selection.blockIndex];
    const candidateText = candidate?.textContent ?? '';
    const slice = candidate ? candidateText.slice(selection.startOffset, selection.endOffset) : '';
    if (candidate && slice && (slice === raw || slice.trim() === needle)) {
      block = candidate;
      start = selection.startOffset;
      end = selection.endOffset;
    } else if (candidate) {
      const index = candidateText.indexOf(raw);
      if (index !== -1) {
        block = candidate;
        start = index;
        end = index + raw.length;
      }
    }
  }

  if (!block) {
    for (const candidate of blocks) {
      const candidateText = candidate.textContent ?? '';
      const index = candidateText.indexOf(needle);
      if (index !== -1) {
        block = candidate;
        start = index;
        end = index + needle.length;
        break;
      }
    }
  }

  if (!block) return false;

  const marks = markRange(block, start, end);
  if (marks.length === 0) return false;

  const first = marks[0];
  first.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  first.focus?.({ preventScroll: true });

  const timer = window.setTimeout(() => {
    clearJumpHighlights(root);
    jumpTimers.delete(root);
  }, JUMP_HIGHLIGHT_MS);
  jumpTimers.set(root, timer);
  return true;
}
