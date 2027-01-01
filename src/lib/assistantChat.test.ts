import { describe, expect, it } from 'vitest';
import {
  assistantChatLessonKey,
  assistantChatStorageKey,
  clearChatEntries,
  loadChatEntries,
  MAX_CHAT_ENTRIES,
  MAX_CHAT_QUOTE_CHARS,
  MAX_CHAT_STORE_CHARS,
  MAX_CHAT_TEXT_CHARS,
  sanitizeChatEntries,
  saveChatEntries,
  type ChatEntry,
} from './assistantChat';
import type { StorageLike } from './store';

function memoryStorage(initial?: Record<string, string>) {
  const data = new Map(Object.entries(initial ?? {}));
  const storage: StorageLike & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  return storage;
}

function makeEntry(id: string, role: 'user' | 'assistant' = 'user', text = 'Привет'): ChatEntry {
  return { id, role, text };
}

describe('assistantChat', () => {
  it('разделяет хранилище гостя и аккаунтов и не смешивает уроки разных курсов', () => {
    expect(assistantChatStorageKey(null)).toBe('pointer/assistant-chat/v1/guest');
    expect(assistantChatStorageKey('user 1')).toBe('pointer/assistant-chat/v1/account/user%201');
    expect(assistantChatStorageKey('a')).not.toBe(assistantChatStorageKey('b'));
    expect(assistantChatLessonKey('course-1', '0.1')).not.toBe(assistantChatLessonKey('course-2', '0.1'));
  });

  it('сохраняет и загружает историю урока с цитатой и метаданными', () => {
    const storage = memoryStorage();
    const guest = assistantChatStorageKey(null);
    const account = assistantChatStorageKey('u1');
    const lessonA = assistantChatLessonKey('c1', '0.0');
    const lessonB = assistantChatLessonKey('c1', '0.1');
    const quote = { selectedText: 'цикл for', blockIndex: 1, startOffset: 5, endOffset: 13 };

    saveChatEntries(
      guest,
      lessonA,
      [
        { id: '1', role: 'user', text: 'Что такое цикл?', quote },
        { id: '2', role: 'assistant', text: '**Цикл** повторяет...', model: 'model-1', tokens: 42 },
      ],
      storage,
    );

    expect(loadChatEntries(guest, lessonA, storage)).toEqual([
      { id: '1', role: 'user', text: 'Что такое цикл?', quote },
      { id: '2', role: 'assistant', text: '**Цикл** повторяет...', model: 'model-1', tokens: 42 },
    ]);
    expect(loadChatEntries(guest, lessonB, storage)).toEqual([]);
    expect(loadChatEntries(account, lessonA, storage)).toEqual([]);
  });

  it('сохраняет предложение исправления урока и его статус', () => {
    const storage = memoryStorage();
    const owner = assistantChatStorageKey(null);
    const key = assistantChatLessonKey('c1', '0.0');
    const proposal = {
      patch: { content: '## Исправленный урок\n\nНовый текст.' },
      changed: ['текст урока'],
      warnings: [],
      status: 'pending' as const,
    };
    saveChatEntries(owner, key, [{ id: '1', role: 'assistant', text: 'Есть правка', proposal }], storage);

    expect(loadChatEntries(owner, key, storage)[0].proposal).toEqual(proposal);
  });

  it('не сохраняет сообщения об ошибках и чистит битые поля', () => {
    const storage = memoryStorage();
    const key = assistantChatLessonKey('c1', '0.0');
    saveChatEntries(
      assistantChatStorageKey(null),
      key,
      [
        makeEntry('1', 'user'),
        { id: '2', role: 'error', text: 'Сбой' },
        { id: '3', role: 'assistant', text: 'Ответ', tokens: -5 },
      ],
      storage,
    );
    expect(loadChatEntries(assistantChatStorageKey(null), key, storage)).toEqual([
      makeEntry('1', 'user'),
      makeEntry('3', 'assistant', 'Ответ'),
    ]);

    expect(sanitizeChatEntries([{ id: 'x' }, null, { id: 'y', role: 'user', text: 5 }])).toEqual([]);
  });

  it('не падает на повреждённом JSON и неверной структуре', () => {
    const storage = memoryStorage({ 'pointer/assistant-chat/v1/guest': '{не json' });
    expect(loadChatEntries('pointer/assistant-chat/v1/guest', 'c1::0.0', storage)).toEqual([]);

    const broken = memoryStorage({
      'pointer/assistant-chat/v1/guest': JSON.stringify({ 'c1::0.0': { entries: 'нет' } }),
    });
    expect(loadChatEntries('pointer/assistant-chat/v1/guest', 'c1::0.0', broken)).toEqual([]);
  });

  it('обрезает длинные сообщения и цитаты', () => {
    const storage = memoryStorage();
    const owner = assistantChatStorageKey(null);
    const key = assistantChatLessonKey('c1', '0.0');
    saveChatEntries(
      owner,
      key,
      [
        makeEntry('1', 'assistant', 'а'.repeat(MAX_CHAT_TEXT_CHARS + 50)),
        {
          ...makeEntry('2', 'user'),
          quote: { selectedText: 'я'.repeat(MAX_CHAT_QUOTE_CHARS + 10), blockIndex: -1, startOffset: 2 },
        },
      ],
      storage,
    );
    const loaded = loadChatEntries(owner, key, storage);

    expect(loaded).toHaveLength(2);
    expect(loaded[0].text).toHaveLength(MAX_CHAT_TEXT_CHARS + 1);
    expect(loaded[0].text.endsWith('…')).toBe(true);
    expect(loaded[1].quote?.selectedText).toHaveLength(MAX_CHAT_QUOTE_CHARS + 1);
    expect(loaded[1].quote?.blockIndex).toBeUndefined();
    expect(loaded[1].quote?.startOffset).toBe(2);
  });

  it('оставляет только последние MAX_CHAT_ENTRIES сообщений', () => {
    const storage = memoryStorage();
    const owner = assistantChatStorageKey(null);
    const key = assistantChatLessonKey('c1', '0.0');
    const entries = Array.from({ length: MAX_CHAT_ENTRIES + 3 }, (_, index) =>
      makeEntry(String(index), 'assistant', 'коротко'),
    );
    saveChatEntries(owner, key, entries, storage);
    const loaded = loadChatEntries(owner, key, storage);

    expect(loaded).toHaveLength(MAX_CHAT_ENTRIES);
    expect(loaded[0].id).toBe('3');
    expect(loaded[loaded.length - 1].id).toBe(String(MAX_CHAT_ENTRIES + 2));
  });

  it('очищает историю только выбранного урока', () => {
    const storage = memoryStorage();
    const owner = assistantChatStorageKey(null);
    const lessonA = assistantChatLessonKey('c1', '0.0');
    const lessonB = assistantChatLessonKey('c1', '0.1');
    saveChatEntries(owner, lessonA, [makeEntry('1')], storage);
    saveChatEntries(owner, lessonB, [makeEntry('2')], storage);

    clearChatEntries(owner, lessonA, storage);
    expect(loadChatEntries(owner, lessonA, storage)).toEqual([]);
    expect(loadChatEntries(owner, lessonB, storage)).toHaveLength(1);

    clearChatEntries(owner, lessonB, storage);
    expect(storage.data.has(owner)).toBe(false);
  });

  it('не пробрасывает ошибку переполненного localStorage', () => {
    const failing: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    expect(() =>
      saveChatEntries(assistantChatStorageKey(null), assistantChatLessonKey('c1', '0.0'), [makeEntry('1')], failing),
    ).not.toThrow();
  });

  it('укладывается в общий бюджет хранилища, удаляя самые старые уроки', () => {
    const storage = memoryStorage();
    const owner = assistantChatStorageKey(null);
    const older = assistantChatLessonKey('c1', '0.0');
    const current = assistantChatLessonKey('c1', '0.1');
    const long = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `${prefix}${index}`,
        role: 'assistant' as const,
        text: 'я'.repeat(MAX_CHAT_TEXT_CHARS),
      }));

    saveChatEntries(owner, older, long('o', MAX_CHAT_ENTRIES), storage);
    saveChatEntries(owner, current, long('c', 10), storage);

    const raw = storage.data.get(owner) ?? '';
    expect(raw.length).toBeLessThanOrEqual(MAX_CHAT_STORE_CHARS);
    expect(loadChatEntries(owner, current, storage).length).toBeGreaterThan(0);
    expect(loadChatEntries(owner, older, storage)).toEqual([]);
  });
});
