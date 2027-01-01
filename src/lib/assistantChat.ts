import type { AssistantSelection } from './assistant';
import {
  sanitizeLessonFixProposal,
  type LessonFixProposal,
} from './lessonFix';
import type { StorageLike } from './store';

export const CHAT_STORAGE_PREFIX = 'pointer/assistant-chat/v1';
export const MAX_CHAT_ENTRIES = 80;
export const MAX_CHAT_TEXT_CHARS = 12_000;
export const MAX_CHAT_QUOTE_CHARS = 500;
export const MAX_CHAT_STORE_CHARS = 600_000;

export type ChatEntryRole = 'user' | 'assistant' | 'error';

export interface ChatEntry {
  id: string;
  role: ChatEntryRole;
  text: string;
  quote?: AssistantSelection;
  model?: string;
  tokens?: number;
  proposal?: LessonFixProposal;
}

interface StoredLessonChat {
  entries: ChatEntry[];
  updatedAt: number;
}

type ChatStore = Record<string, StoredLessonChat>;

function defaultStorage(): StorageLike | undefined {
  return typeof window === 'undefined' ? undefined : window.localStorage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Ключ хранилища истории чата: отдельный для гостя и каждого аккаунта. */
export function assistantChatStorageKey(ownerId: string | null): string {
  return ownerId
    ? `${CHAT_STORAGE_PREFIX}/account/${encodeURIComponent(ownerId)}`
    : `${CHAT_STORAGE_PREFIX}/guest`;
}

/** Ключ урока внутри хранилища: курс + позиционный ключ урока, чтобы курсы не пересекались. */
export function assistantChatLessonKey(courseId: string, lessonKey: string): string {
  return `${encodeURIComponent(courseId)}::${lessonKey}`;
}

export function createChatEntryId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function truncate(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function sanitizeQuote(value: unknown): AssistantSelection | undefined {
  if (!isRecord(value) || typeof value.selectedText !== 'string' || !value.selectedText.trim()) {
    return undefined;
  }
  const quote: AssistantSelection = {
    selectedText: truncate(value.selectedText, MAX_CHAT_QUOTE_CHARS),
  };
  for (const field of ['blockIndex', 'startOffset', 'endOffset'] as const) {
    const raw = value[field];
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) quote[field] = raw;
  }
  return quote;
}

function sanitizeEntry(value: unknown): ChatEntry | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== 'string' || !value.id) return null;
  if (value.role !== 'user' && value.role !== 'assistant') return null;
  if (typeof value.text !== 'string') return null;

  const entry: ChatEntry = {
    id: value.id,
    role: value.role,
    text: truncate(value.text, MAX_CHAT_TEXT_CHARS),
  };
  const quote = sanitizeQuote(value.quote);
  if (quote) entry.quote = quote;
  if (typeof value.model === 'string' && value.model.trim()) {
    entry.model = value.model.slice(0, 120);
  }
  if (typeof value.tokens === 'number' && Number.isFinite(value.tokens) && value.tokens >= 0) {
    entry.tokens = Math.floor(value.tokens);
  }
  if (entry.role === 'assistant' && value.proposal !== undefined) {
    const proposal = sanitizeLessonFixProposal(value.proposal);
    if (proposal) entry.proposal = proposal;
  }
  return entry;
}

/** Оставляет только сериализуемые сообщения пользователя и ассистента и обрезает хвост истории. */
export function sanitizeChatEntries(value: unknown): ChatEntry[] {
  if (!Array.isArray(value)) return [];
  const entries = value
    .map(sanitizeEntry)
    .filter((entry): entry is ChatEntry => entry !== null);
  return entries.slice(-MAX_CHAT_ENTRIES);
}

function loadStore(storage: StorageLike, storageKey: string): ChatStore {
  const raw = storage.getItem(storageKey);
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};

  const store: ChatStore = {};
  for (const [lessonKey, value] of Object.entries(parsed)) {
    if (!isRecord(value)) continue;
    const entries = sanitizeChatEntries(value.entries);
    if (entries.length === 0) continue;
    store[lessonKey] = {
      entries,
      updatedAt:
        typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
          ? value.updatedAt
          : 0,
    };
  }
  return store;
}

function pruneStore(store: ChatStore, keepKey: string, maxChars: number): void {
  const size = () => JSON.stringify(store).length;
  while (size() > maxChars) {
    let oldestKey: string | null = null;
    let oldestAt = Infinity;
    for (const [key, value] of Object.entries(store)) {
      if (key === keepKey) continue;
      if (value.updatedAt < oldestAt) {
        oldestAt = value.updatedAt;
        oldestKey = key;
      }
    }
    if (oldestKey === null) break;
    delete store[oldestKey];
  }

  const current = store[keepKey];
  if (!current) return;
  while (current.entries.length > 1 && size() > maxChars) {
    current.entries.shift();
  }
}

export function loadChatEntries(
  storageKey: string,
  lessonKey: string,
  storage: StorageLike | undefined = defaultStorage(),
): ChatEntry[] {
  if (!storage) return [];
  return loadStore(storage, storageKey)[lessonKey]?.entries ?? [];
}

export function saveChatEntries(
  storageKey: string,
  lessonKey: string,
  entries: readonly ChatEntry[],
  storage: StorageLike | undefined = defaultStorage(),
): void {
  if (!storage) return;
  const store = loadStore(storage, storageKey);
  const clean = sanitizeChatEntries([...entries]);
  if (clean.length === 0) {
    delete store[lessonKey];
  } else {
    store[lessonKey] = { entries: clean, updatedAt: Date.now() };
  }
  pruneStore(store, lessonKey, MAX_CHAT_STORE_CHARS);

  if (Object.keys(store).length === 0) {
    try {
      storage.removeItem(storageKey);
    } catch {
      // Хранилище недоступно — удалять нечего.
    }
    return;
  }
  try {
    storage.setItem(storageKey, JSON.stringify(store));
  } catch {
    // Переполненный localStorage не должен ломать чат.
  }
}

export function clearChatEntries(
  storageKey: string,
  lessonKey: string,
  storage: StorageLike | undefined = defaultStorage(),
): void {
  saveChatEntries(storageKey, lessonKey, [], storage);
}
