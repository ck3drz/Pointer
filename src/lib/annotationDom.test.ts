// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jumpToSelection } from './annotationDom';

function makeRoot(): HTMLElement {
  document.body.innerHTML = `
    <div class="course-prose">
      <p>Первый абзац про цикл for.</p>
      <p>Второй абзац про цикл while.</p>
    </div>
  `;
  return document.querySelector<HTMLElement>('.course-prose')!;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('jumpToSelection', () => {
  it('переходит к фрагменту по якорю и временно подсвечивает его', () => {
    const root = makeRoot();
    const blockText = root.children[1].textContent ?? '';
    const start = blockText.indexOf('цикл while');
    const end = start + 'цикл while'.length;
    expect(
      jumpToSelection(root, {
        selectedText: 'цикл while',
        blockIndex: 1,
        startOffset: start,
        endOffset: end,
      }),
    ).toBe(true);
    const mark = root.querySelector<HTMLElement>('mark[data-jump-highlight]');
    expect(mark?.textContent).toBe('цикл while');
    expect(root.children[0].querySelector('mark')).toBeNull();
    expect(root.children[1].querySelector('mark')).not.toBeNull();
    vi.advanceTimersByTime(3000);
    expect(root.querySelector('mark')).toBeNull();
    expect(root.children[1].textContent).toBe(blockText);
  });

  it('без якоря находит текст урока и переходит к нужному блоку', () => {
    const root = makeRoot();
    expect(jumpToSelection(root, { selectedText: 'цикл while' })).toBe(true);
    const mark = root.querySelector('mark[data-jump-highlight]');
    expect(mark?.textContent).toBe('цикл while');
    expect(mark ? root.children[1].contains(mark) : false).toBe(true);
  });

  it('при повторе фразы ориентируется на блок из якоря', () => {
    document.body.innerHTML = '<div class="course-prose"><p>повтор</p><p>повтор</p></div>';
    const root = document.querySelector<HTMLElement>('.course-prose')!;
    expect(
      jumpToSelection(root, { selectedText: 'повтор', blockIndex: 1, startOffset: 0, endOffset: 6 }),
    ).toBe(true);
    expect(root.children[0].querySelector('mark')).toBeNull();
    expect(root.children[1].querySelector('mark')?.textContent).toBe('повтор');
  });

  it('возвращает false, если фрагмента нет в уроке', () => {
    const root = makeRoot();
    expect(jumpToSelection(root, { selectedText: 'такого текста нет' })).toBe(false);
    expect(root.querySelector('mark')).toBeNull();
  });

  it('снимает прошлую подсветку перед новым переходом', () => {
    const root = makeRoot();
    expect(jumpToSelection(root, { selectedText: 'цикл for' })).toBe(true);
    expect(root.querySelectorAll('mark[data-jump-highlight]')).toHaveLength(1);
    expect(jumpToSelection(root, { selectedText: 'цикл while' })).toBe(true);
    const marks = root.querySelectorAll('mark[data-jump-highlight]');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('цикл while');
  });
});
