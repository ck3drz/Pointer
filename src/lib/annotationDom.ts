import { resolveAnnotation, type TextAnnotation } from './annotations';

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

/** Снимает прошлую подсветку и накладывает аннотации заново. Фрагменты, которые нельзя найти, пропускаются. */
export function applyAnnotationMarks(
  root: HTMLElement,
  annotations: TextAnnotation[],
  makeMark: (annotation: TextAnnotation) => HTMLElement,
): number {
  root.querySelectorAll('mark[data-annotation-id]').forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  });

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
