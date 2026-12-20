// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  consumePendingAiSelection,
  PENDING_AI_SELECTION_KEY,
  stashPendingAiSelection,
} from './assistant';

describe('перенос выделения между уроком и настройками AI', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('сохраняет и однократно возвращает выделенный фрагмент', () => {
    const selection = {
      selectedText: 'Цикл for',
      blockIndex: 2,
      startOffset: 10,
      endOffset: 18,
    };
    stashPendingAiSelection(selection);
    expect(sessionStorage.getItem(PENDING_AI_SELECTION_KEY)).toContain('Цикл for');

    expect(consumePendingAiSelection()).toEqual(selection);
    expect(consumePendingAiSelection()).toBeNull();
  });

  it('игнорирует пустое выделение и повреждённые данные', () => {
    stashPendingAiSelection({ selectedText: '   ' });
    expect(sessionStorage.getItem(PENDING_AI_SELECTION_KEY)).toBeNull();

    sessionStorage.setItem(PENDING_AI_SELECTION_KEY, '{не json');
    expect(consumePendingAiSelection()).toBeNull();
  });
});
