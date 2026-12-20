import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppState, Course, CourseProgress, CourseBlueprint, CourseTerm, QuizResult, CustomBlock } from '../types';
import { sanitizeAnnotations, type TextAnnotation } from './annotations';
import { sanitizeNoteItems, type NoteItem } from './notes';
import { emptyProgress, saveState } from './store';
import {
  accountStateKey,
  annotationsBaselineSynced,
  loadSyncBase,
  markAnnotationsBaselineSynced,
  saveSyncBase,
} from './syncStorage';
import {
  reconcileAppState,
  type ConflictResolutions,
  type SyncConflict,
} from './syncReconciliation';
import { loadSupabase } from './supabase';
import { validateBlueprint } from './validate';

type TableName = 'courses' | 'lesson_progress' | 'course_notes' | 'schedule';
const SYNC_PAGE_SIZE = 500;
export type RawRow = Record<string, unknown> & {
  user_id: string;
  deleted_at: string | null;
  updated_at?: string;
};

export interface CloudRows {
  courses: RawRow[];
  progress: RawRow[];
  notes: RawRow[];
  schedule: RawRow[];
}

function isUuid(value: string): boolean {
  return /^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

interface TargetRows {
  courses: RawRow[];
  lesson_progress: RawRow[];
  course_notes: RawRow[];
  schedule: RawRow[];
}

interface SyncOutcome {
  state: AppState;
  conflicts: SyncConflict[];
  syncedAt: number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isQuizResult(value: unknown): value is QuizResult {
  return (
    isRecord(value) &&
    typeof value.bestScore === 'number' &&
    typeof value.lastScore === 'number' &&
    typeof value.attempts === 'number' &&
    typeof value.passed === 'boolean' &&
    typeof value.updatedAt === 'number'
  );
}

function normalizeAnnotations(value: unknown): TextAnnotation[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error('В облаке найден некорректный список аннотаций. Синхронизация остановлена.');
  }
  const annotations = sanitizeAnnotations(value);
  if (annotations.length !== value.length) {
    throw new Error('В облаке найдена повреждённая аннотация. Синхронизация остановлена.');
  }
  return annotations;
}

function normalizeNoteItems(value: unknown): NoteItem[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error('В облаке найден некорректный список заметок. Синхронизация остановлена.');
  }
  const items = sanitizeNoteItems(value);
  if (items.length !== value.length) {
    throw new Error('В облаке найдена повреждённая заметка. Синхронизация остановлена.');
  }
  return items;
}

function normalizeBlocks(value: unknown): CustomBlock[] {
  if (!Array.isArray(value)) throw new Error('В облаке найден некорректный список пользовательских блоков.');
  return value.map((block) => {
    if (
      !isRecord(block) ||
      typeof block.id !== 'string' ||
      typeof block.title !== 'string' ||
      typeof block.content !== 'string' ||
      typeof block.createdAt !== 'number'
    ) {
      throw new Error('В облаке найден повреждённый пользовательский блок. Синхронизация остановлена.');
    }
    return {
      id: block.id,
      title: block.title,
      content: block.content,
      createdAt: block.createdAt,
    };
  });
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const LESSON_KEY = /^\d+\.\d+$/;

function isIsoDay(value: string): boolean {
  if (!ISO_DAY.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseCloudDay(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value);
  return match && isIsoDay(match[1]) ? match[1] : null;
}

function normalizeTerm(value: unknown): CourseTerm | undefined {
  if (value === null || value === undefined) return undefined;
  if (
    !isRecord(value) ||
    typeof value.start !== 'string' ||
    typeof value.deadline !== 'string' ||
    !isIsoDay(value.start) ||
    !isIsoDay(value.deadline) ||
    value.start > value.deadline
  ) {
    throw new Error('В облаке найден некорректный срок курса. Синхронизация остановлена.');
  }
  return { start: value.start, deadline: value.deadline };
}

function throwIfError(error: { message?: string; code?: string } | null): void {
  if (!error) return;
  if (
    error.code === '42703' ||
    error.code === '42P01' ||
    error.message?.includes('deleted_at') ||
    error.message?.includes('client_id')
  ) {
    throw new Error(
      'Схема Supabase устарела. Запустите обновлённый файл supabase/schema.sql в SQL Editor и повторите синхронизацию.',
    );
  }
  if (error.code === '42501') {
    throw new Error(
      'Supabase отклонил доступ к данным. Проверьте владельческие RLS-политики в supabase/schema.sql; права доступа не изменены.',
    );
  }
  throw new Error(error.message || 'Неизвестная ошибка Supabase.');
}

export async function fetchAllPages<T>(
  loadPage: (from: number, to: number) => Promise<T[]>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += SYNC_PAGE_SIZE) {
    const page = await loadPage(from, from + SYNC_PAGE_SIZE - 1);
    rows.push(...page);
    if (page.length < SYNC_PAGE_SIZE) return rows;
  }
}

async function fetchCloudRows(client: SupabaseClient, userId: string): Promise<CloudRows> {
  const [coursesResult, progressResult, notesResult, scheduleResult] = await Promise.all([
    fetchAllPages(async (from, to) => {
      const { data, error } = await client
        .from('courses')
        .select('id,user_id,client_id,blueprint,source,created_at,updated_at,deleted_at')
        .eq('user_id', userId)
        .order('id')
        .range(from, to);
      throwIfError(error);
      return (data ?? []) as RawRow[];
    }),
    fetchAllPages(async (from, to) => {
      const { data, error } = await client
        .from('lesson_progress')
        .select('user_id,course_id,lesson_key,done,done_at,note,note_items,quiz,updated_at,deleted_at')
        .eq('user_id', userId)
        .order('course_id')
        .order('lesson_key')
        .range(from, to);
      throwIfError(error);
      return (data ?? []) as RawRow[];
    }),
    fetchAllPages(async (from, to) => {
      const { data, error } = await client
        .from('course_notes')
        .select('user_id,course_id,note,note_items,blocks,term,annotations,updated_at,deleted_at')
        .eq('user_id', userId)
        .order('course_id')
        .range(from, to);
      throwIfError(error);
      return (data ?? []) as RawRow[];
    }),
    fetchAllPages(async (from, to) => {
      const { data, error } = await client
        .from('schedule')
        .select('user_id,course_id,lesson_key,due_date,updated_at,deleted_at')
        .eq('user_id', userId)
        .order('course_id')
        .order('lesson_key')
        .range(from, to);
      throwIfError(error);
      return (data ?? []) as RawRow[];
    }),
  ]);
  return {
    courses: coursesResult,
    progress: progressResult,
    notes: notesResult,
    schedule: scheduleResult,
  };
}

function dateToNumber(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : date;
}

export function cloudRowsToState(rows: CloudRows): AppState {
  const activeCourses = rows.courses.filter((row) => row.deleted_at === null);
  const localCourseIdByCloudId = new Map<string, string>();
  for (const row of rows.courses) {
    if (
      typeof row.id !== 'string' ||
      !row.id ||
      typeof row.client_id !== 'string' ||
      !row.client_id
    ) {
      throw new Error('В облаке найден курс без исходного ID. Синхронизация остановлена.');
    }
    localCourseIdByCloudId.set(row.id, row.client_id);
  }
  const activeCourseIds = new Set(
    activeCourses.map((row) => localCourseIdByCloudId.get(String(row.id)) ?? String(row.id)),
  );
  const courses: Course[] = activeCourses.map((row) => {
    if (!isRecord(row.blueprint) || typeof row.id !== 'string') {
      throw new Error('В облаке найден повреждённый курс. Синхронизация остановлена без перезаписи данных.');
    }
    const parsed = validateBlueprint(row.blueprint);
    if (!parsed.ok) {
      throw new Error(
        `Курс из облака «${String(row.blueprint.title ?? row.id)}» повреждён: ${parsed.issues
          .slice(0, 3)
          .map((issue) => `${issue.path}: ${issue.message}`)
          .join('; ')}`,
      );
    }
    const blueprint = parsed.course;
    return {
      ...blueprint,
      id: localCourseIdByCloudId.get(row.id) ?? row.id,
      createdAt: dateToNumber(row.created_at) ?? 0,
      source: row.source === 'demo' ? 'demo' : 'import',
    };
  });
  const progress: Record<string, CourseProgress> = {};

  function resolveCourseId(row: RawRow): string | null {
    if (typeof row.course_id !== 'string' || !row.course_id) {
      throw new Error('В облачной записи отсутствует идентификатор курса. Синхронизация остановлена.');
    }
    const courseId = localCourseIdByCloudId.get(row.course_id);
    if (courseId === undefined) {
      throw new Error('В облаке найдены записи неизвестного курса. Синхронизация остановлена.');
    }
    return activeCourseIds.has(courseId) ? courseId : null;
  }

  function resolveLessonKey(row: RawRow): string {
    if (typeof row.lesson_key !== 'string' || !LESSON_KEY.test(row.lesson_key)) {
      throw new Error('В облаке найден некорректный ключ урока. Синхронизация остановлена.');
    }
    return row.lesson_key;
  }

  for (const row of rows.progress) {
    if (row.deleted_at !== null) continue;
    const courseId = resolveCourseId(row);
    if (!courseId) continue;
    const lessonKey = resolveLessonKey(row);
    if (typeof row.done !== 'boolean') {
      throw new Error('В облаке найден повреждённый прогресс урока. Синхронизация остановлена.');
    }
    const current = progress[courseId] ?? emptyProgress();
    if (
      row.note !== null &&
      row.note !== undefined &&
      typeof row.note !== 'string'
    ) {
      throw new Error('В облаке найдена повреждённая заметка к уроку. Синхронизация остановлена.');
    }
    if (row.quiz !== null && row.quiz !== undefined && !isQuizResult(row.quiz)) {
      throw new Error('В облаке найден повреждённый результат теста. Синхронизация остановлена.');
    }
    const quiz = isQuizResult(row.quiz) ? row.quiz : null;
    const noteItems = normalizeNoteItems(row.note_items);
    const doneAt = dateToNumber(row.done_at);
    if (row.done_at !== null && row.done_at !== undefined && doneAt === undefined) {
      throw new Error('В облаке найдена некорректная дата прогресса. Синхронизация остановлена.');
    }
    progress[courseId] = {
      ...current,
      done: row.done ? { ...current.done, [lessonKey]: true } : current.done,
      ...(doneAt === undefined
        ? {}
        : { doneAt: { ...(current.doneAt ?? {}), [lessonKey]: doneAt } }),
      ...(typeof row.note === 'string' && row.note.trim()
        ? { notes: { ...current.notes, [lessonKey]: row.note } }
        : {}),
      ...(noteItems.length > 0
        ? { lessonNoteItems: { ...(current.lessonNoteItems ?? {}), [lessonKey]: noteItems } }
        : {}),
      ...(quiz ? { quiz: { ...(current.quiz ?? {}), [lessonKey]: quiz } } : {}),
    };
  }

  for (const row of rows.notes) {
    if (row.deleted_at !== null) continue;
    const courseId = resolveCourseId(row);
    if (!courseId) continue;
    if (row.note !== null && row.note !== undefined && typeof row.note !== 'string') {
      throw new Error('В облаке найдена повреждённая заметка к курсу. Синхронизация остановлена.');
    }
    const current = progress[courseId] ?? emptyProgress();
    const term = normalizeTerm(row.term);
    const annotations = normalizeAnnotations(row.annotations);
    const courseNoteItems = normalizeNoteItems(row.note_items);
    progress[courseId] = {
      ...current,
      courseNote: typeof row.note === 'string' ? row.note : '',
      ...(courseNoteItems.length > 0 ? { courseNoteItems } : {}),
      blocks: normalizeBlocks(row.blocks),
      ...(term ? { term } : {}),
      ...(annotations.length > 0 ? { annotations } : {}),
    };
  }

  const schedule: Record<string, string> = {};
  for (const row of rows.schedule) {
    if (row.deleted_at !== null) continue;
    const courseId = resolveCourseId(row);
    if (!courseId) continue;
    const lessonKey = resolveLessonKey(row);
    const dueDate = parseCloudDay(row.due_date);
    if (!dueDate) {
      throw new Error('В облаке найдена некорректная дата расписания. Синхронизация остановлена.');
    }
    schedule[`${courseId}::${lessonKey}`] = dueDate;
  }

  return { courses, progress, schedule };
}

function blueprintOf(course: Course): CourseBlueprint {
  return {
    schema: course.schema,
    title: course.title,
    goal: course.goal,
    audience: course.audience,
    duration: course.duration,
    modules: course.modules,
  };
}

function stateToRows(state: AppState, userId: string, remoteCourses: RawRow[]): TargetRows {
  const courseIds = new Set(state.courses.map((course) => course.id));
  const cloudIdByClientId = new Map(
    remoteCourses.map((row) => [
      typeof row.client_id === 'string' ? row.client_id : String(row.id),
      String(row.id),
    ]),
  );
  for (const course of state.courses) {
    if (!cloudIdByClientId.has(course.id)) {
      cloudIdByClientId.set(course.id, isUuid(course.id) ? course.id : createUuid());
    }
  }
  const courses: RawRow[] = state.courses.map((course) => ({
    id: cloudIdByClientId.get(course.id)!,
    user_id: userId,
    client_id: course.id,
    blueprint: blueprintOf(course),
    source: course.source,
    created_at: new Date(course.createdAt).toISOString(),
    deleted_at: null,
  }));
  const progress: RawRow[] = [];

  for (const [courseId, value] of Object.entries(state.progress)) {
    if (!courseIds.has(courseId)) continue;
    const lessonKeys = new Set([
      ...Object.keys(value.done),
      ...Object.keys(value.doneAt ?? {}),
      ...Object.keys(value.notes),
      ...Object.keys(value.lessonNoteItems ?? {}),
      ...Object.keys(value.quiz ?? {}),
    ]);
    for (const lessonKey of lessonKeys) {
      progress.push({
        user_id: userId,
        course_id: cloudIdByClientId.get(courseId)!,
        lesson_key: lessonKey,
        done: Boolean(value.done[lessonKey]),
        done_at: value.doneAt?.[lessonKey]
          ? new Date(value.doneAt[lessonKey]).toISOString()
          : null,
        note: value.notes[lessonKey] ?? null,
        note_items: value.lessonNoteItems?.[lessonKey] ?? [],
        quiz: value.quiz?.[lessonKey] ?? null,
        deleted_at: null,
      });
    }
  }

  const notes: RawRow[] = [];
  for (const [courseId, value] of Object.entries(state.progress)) {
    if (!courseIds.has(courseId)) continue;
    const note = value.courseNote?.trim() ? value.courseNote : null;
    const blocks = value.blocks ?? [];
    const term = value.term ?? null;
    const annotations = value.annotations ?? [];
    const noteItems = value.courseNoteItems ?? [];
    if (
      note === null &&
      noteItems.length === 0 &&
      blocks.length === 0 &&
      term === null &&
      annotations.length === 0
    ) {
      continue;
    }
    notes.push({
      user_id: userId,
      course_id: cloudIdByClientId.get(courseId)!,
      note,
      note_items: noteItems,
      blocks,
      term,
      annotations,
      deleted_at: null,
    });
  }

  const schedule: RawRow[] = [];
  for (const [key, dueDate] of Object.entries(state.schedule)) {
    const separator = key.indexOf('::');
    if (separator <= 0) continue;
    const courseId = key.slice(0, separator);
    const lessonKey = key.slice(separator + 2);
    if (!courseIds.has(courseId) || !lessonKey) continue;
    schedule.push({
      user_id: userId,
      course_id: cloudIdByClientId.get(courseId)!,
      lesson_key: lessonKey,
      due_date: dueDate,
      deleted_at: null,
    });
  }

  return { courses, lesson_progress: progress, course_notes: notes, schedule };
}

function rowKey(table: TableName, row: RawRow): string {
  if (table === 'courses') return String(row.id);
  if (table === 'course_notes') return String(row.course_id);
  return `${String(row.course_id)}::${String(row.lesson_key)}`;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (!isRecord(value)) return JSON.stringify(value) ?? 'undefined';
  return `{${Object.keys(value)
    .filter((key) => key !== 'updated_at' && key !== 'deleted_at')
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
    .join(',')}}`;
}

function matchesPayload(remote: RawRow, target: RawRow): boolean {
  if (remote.deleted_at !== null) return false;
  if (typeof remote.created_at === 'string' && typeof target.created_at === 'string') {
    if (Date.parse(remote.created_at) !== Date.parse(target.created_at)) return false;
  }
  if (typeof remote.done_at === 'string' && typeof target.done_at === 'string') {
    if (Date.parse(remote.done_at) !== Date.parse(target.done_at)) return false;
  }
  const remoteNormalized = { ...remote };
  const targetNormalized = { ...target };
  if ('created_at' in remoteNormalized) {
    remoteNormalized.created_at = dateToNumber(remoteNormalized.created_at) ?? null;
    targetNormalized.created_at = dateToNumber(targetNormalized.created_at) ?? null;
  }
  if ('done_at' in remoteNormalized) {
    remoteNormalized.done_at = dateToNumber(remoteNormalized.done_at) ?? null;
    targetNormalized.done_at = dateToNumber(targetNormalized.done_at) ?? null;
  }
  return canonical(remoteNormalized) === canonical(targetNormalized);
}

async function updateRow(
  client: SupabaseClient,
  table: TableName,
  userId: string,
  row: RawRow,
  patch: RawRow,
): Promise<void> {
  if (typeof row.updated_at !== 'string') {
    throw new Error('В облачной записи отсутствует версия обновления. Ничего не перезаписано.');
  }
  let query = client
    .from(table)
    .update(patch)
    .eq('user_id', userId)
    .eq('updated_at', row.updated_at);
  const keys =
    table === 'courses'
      ? ['id']
      : table === 'course_notes'
        ? ['course_id']
        : ['course_id', 'lesson_key'];
  for (const key of keys) query = query.eq(key, row[key]);
  const { data, error } = await query.select('updated_at');
  throwIfError(error);
  if (!data || data.length !== 1) {
    throw new Error('Данные в облаке изменились во время синхронизации. Ничего не перезаписано; повторите попытку.');
  }
}

async function insertRow(
  client: SupabaseClient,
  table: TableName,
  row: RawRow,
): Promise<void> {
  const { error } = await client.from(table).insert(row);
  throwIfError(error);
}

async function applyTable(
  client: SupabaseClient,
  table: TableName,
  userId: string,
  remoteRows: RawRow[],
  targetRows: RawRow[],
): Promise<void> {
  const remoteByKey = new Map(remoteRows.map((row) => [rowKey(table, row), row]));
  const targetByKey = new Map(targetRows.map((row) => [rowKey(table, row), row]));
  const allKeys = new Set([...remoteByKey.keys(), ...targetByKey.keys()]);

  for (const key of allKeys) {
    const remote = remoteByKey.get(key);
    const target = targetByKey.get(key);
    if (remote && !target) {
      if (remote.deleted_at === null) {
        await updateRow(client, table, userId, remote, {
          deleted_at: new Date().toISOString(),
        } as RawRow);
      }
      continue;
    }
    if (!target) continue;
    if (!remote) {
      await insertRow(client, table, target);
      continue;
    }
    if (matchesPayload(remote, target)) continue;
    await updateRow(client, table, userId, remote, target);
  }
}

async function writeCloudState(
  client: SupabaseClient,
  userId: string,
  remote: CloudRows,
  target: AppState,
): Promise<void> {
  const targetRows = stateToRows(target, userId, remote.courses);
  await applyTable(client, 'courses', userId, remote.courses, targetRows.courses);
  await applyTable(client, 'lesson_progress', userId, remote.progress, targetRows.lesson_progress);
  await applyTable(client, 'course_notes', userId, remote.notes, targetRows.course_notes);
  await applyTable(client, 'schedule', userId, remote.schedule, targetRows.schedule);
}

function withoutLegacyAnnotations(state: AppState): AppState {
  let changed = false;
  const progress: Record<string, CourseProgress> = {};
  for (const [courseId, value] of Object.entries(state.progress)) {
    if (value.annotations === undefined) {
      progress[courseId] = value;
      continue;
    }
    const rest = { ...value };
    delete rest.annotations;
    progress[courseId] = rest;
    changed = true;
  }
  return changed ? { ...state, progress } : state;
}

function formatSyncError(cause: unknown): Error {
  if (cause instanceof Error && cause.message.startsWith('Схема Supabase')) return cause;
  if (cause instanceof Error && cause.message.startsWith('Данные в облаке изменились')) return cause;
  const text = cause instanceof Error ? cause.message : String(cause);
  const lower = text.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return new Error('Не удалось связаться с Supabase. Проверьте подключение к интернету и повторите синхронизацию.');
  }
  return new Error(`Не удалось синхронизировать данные с Supabase: ${text}`);
}

export async function syncAccountState(
  userId: string,
  localState: AppState,
  resolutions: ConflictResolutions = {},
): Promise<SyncOutcome> {
  try {
    const client = await loadSupabase();
    if (!client) throw new Error('Supabase не настроен. Проверьте VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY.');

    const [loadedBaseState, remoteRows] = await Promise.all([
      Promise.resolve(loadSyncBase(userId)),
      fetchCloudRows(client, userId),
    ]);
    const baseState =
      loadedBaseState && !annotationsBaselineSynced(userId)
        ? withoutLegacyAnnotations(loadedBaseState)
        : loadedBaseState;
    const remoteState = cloudRowsToState(remoteRows);
    const base = baseState ?? { courses: [], progress: {}, schedule: {} };
    const result = reconcileAppState(base, localState, remoteState, resolutions);
    saveState(result.state, undefined, accountStateKey(userId));
    if (result.conflicts.length > 0) {
      // Спорные записи оставляем в облаке как есть, а всё остальное отправляем.
      // Для конфликтных полей берём облачную сторону, чтобы чужие правки не потерялись.
      const cloudSafe = reconcileAppState(base, localState, remoteState, resolutions, 'remote');
      await writeCloudState(client, userId, remoteRows, cloudSafe.state);
      return { state: result.state, conflicts: result.conflicts, syncedAt: null };
    }

    await writeCloudState(client, userId, remoteRows, result.state);
    saveSyncBase(userId, result.state);
    markAnnotationsBaselineSynced(userId);
    return { state: result.state, conflicts: [], syncedAt: Date.now() };
  } catch (cause) {
    throw formatSyncError(cause);
  }
}
