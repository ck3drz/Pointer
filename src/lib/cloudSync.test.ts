import { describe, expect, it } from 'vitest';
import { demoBlueprint } from '../data/demo';
import {
  cloudRowsToState,
  fetchAllPages,
  type CloudRows,
  type RawRow,
} from './cloudSync';

const CLOUD_COURSE_ID = '11111111-1111-4111-8111-111111111111';
const LOCAL_COURSE_ID = 'course-local';
const USER_ID = '22222222-2222-4222-8222-222222222222';

function courseRow(overrides: Record<string, unknown> = {}): RawRow {
  return {
    id: CLOUD_COURSE_ID,
    user_id: USER_ID,
    client_id: LOCAL_COURSE_ID,
    blueprint: demoBlueprint,
    source: 'import',
    created_at: '2026-12-15T10:00:00Z',
    updated_at: '2026-12-15T10:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

function cloudRows(overrides: Partial<CloudRows> = {}): CloudRows {
  return {
    courses: overrides.courses ?? [courseRow()],
    progress: overrides.progress ?? [],
    notes: overrides.notes ?? [],
    schedule: overrides.schedule ?? [],
  };
}

function scheduleRow(overrides: Record<string, unknown> = {}): RawRow {
  return {
    user_id: USER_ID,
    course_id: CLOUD_COURSE_ID,
    lesson_key: '0.0',
    due_date: '2026-12-20',
    updated_at: '2026-12-15T10:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

function progressRow(overrides: Record<string, unknown> = {}): RawRow {
  return {
    user_id: USER_ID,
    course_id: CLOUD_COURSE_ID,
    lesson_key: '0.0',
    done: true,
    done_at: null,
    note: null,
    quiz: null,
    updated_at: '2026-12-15T10:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

function noteRow(overrides: Record<string, unknown> = {}): RawRow {
  return {
    user_id: USER_ID,
    course_id: CLOUD_COURSE_ID,
    note: 'Заметка',
    blocks: [],
    term: null,
    annotations: [],
    updated_at: '2026-12-15T10:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('cloudRowsToState', () => {
  it('переносит корректные прогресс и расписание', () => {
    const state = cloudRowsToState(
      cloudRows({
        progress: [progressRow({ done_at: '2026-12-15T12:00:00Z' })],
        schedule: [scheduleRow()],
      }),
    );

    expect(state.courses).toHaveLength(1);
    expect(state.courses[0].id).toBe(LOCAL_COURSE_ID);
    expect(state.progress[LOCAL_COURSE_ID].done['0.0']).toBe(true);
    expect(state.progress[LOCAL_COURSE_ID].doneAt?.['0.0']).toBeTypeOf('number');
    expect(state.schedule[`${LOCAL_COURSE_ID}::0.0`]).toBe('2026-12-20');
  });

  it('останавливает синхронизацию при некорректной дате расписания', () => {
    expect(() =>
      cloudRowsToState(cloudRows({ schedule: [scheduleRow({ due_date: '2026-02-31' })] })),
    ).toThrow(/некорректная дата расписания/);
    expect(() =>
      cloudRowsToState(cloudRows({ schedule: [scheduleRow({ due_date: null })] })),
    ).toThrow(/некорректная дата расписания/);
    expect(() =>
      cloudRowsToState(cloudRows({ schedule: [scheduleRow({ due_date: '2026-12-20 junk' })] })),
    ).toThrow(/некорректная дата расписания/);
  });

  it('останавливает синхронизацию при некорректном ключе урока и ссылке на неизвестный курс', () => {
    expect(() =>
      cloudRowsToState(cloudRows({ progress: [progressRow({ lesson_key: 'bad-key' })] })),
    ).toThrow(/некорректный ключ урока/);
    expect(() =>
      cloudRowsToState(
        cloudRows({
          progress: [progressRow({ course_id: '33333333-3333-4333-8333-333333333333' })],
        }),
      ),
    ).toThrow(/неизвестного курса/);
    expect(() =>
      cloudRowsToState(cloudRows({ progress: [progressRow({ course_id: null })] })),
    ).toThrow(/идентификатор курса/);
  });

  it('останавливает синхронизацию при повреждённых прогрессе, заметках и сроке', () => {
    expect(() =>
      cloudRowsToState(cloudRows({ progress: [progressRow({ done: 'yes' })] })),
    ).toThrow(/повреждённый прогресс/);
    expect(() =>
      cloudRowsToState(cloudRows({ progress: [progressRow({ note: 42 })] })),
    ).toThrow(/повреждённая заметка/);
    expect(() => cloudRowsToState(cloudRows({ notes: [noteRow({ note: 42 })] }))).toThrow(
      /повреждённая заметка/,
    );
    expect(() =>
      cloudRowsToState(
        cloudRows({ notes: [noteRow({ term: { start: '2026-02-31', deadline: '2027-01-01' } })] }),
      ),
    ).toThrow(/некорректный срок курса/);
  });

  it('переносит аннотации к фрагментам и останавливается на повреждённых', () => {
    const annotation = {
      id: 'a1',
      lessonKey: '0.0',
      blockIndex: 0,
      selectedText: 'цикл',
      startOffset: 0,
      endOffset: 4,
      type: 'highlight',
      createdAt: 1,
      updatedAt: 1,
    };
    const state = cloudRowsToState(
      cloudRows({ notes: [noteRow({ note: null, annotations: [annotation] })] }),
    );
    expect(state.progress[LOCAL_COURSE_ID].annotations).toEqual([annotation]);

    expect(() =>
      cloudRowsToState(cloudRows({ notes: [noteRow({ annotations: [{ id: 'x' }] })] })),
    ).toThrow(/повреждённая аннотация/);
    expect(() =>
      cloudRowsToState(cloudRows({ notes: [noteRow({ annotations: 'нет' })] })),
    ).toThrow(/некорректный список аннотаций/);
  });

  it('игнорирует мягко удалённые записи и строки удалённого курса', () => {
    const activeCourse = cloudRowsToState(
      cloudRows({
        progress: [
          progressRow({ deleted_at: '2026-12-15T11:00:00Z', lesson_key: 'bad-key' }),
        ],
        schedule: [scheduleRow({ deleted_at: '2026-12-15T11:00:00Z', due_date: 'bad' })],
      }),
    );
    expect(activeCourse.progress).toEqual({});
    expect(activeCourse.schedule).toEqual({});

    const deletedCourse = cloudRows({
      courses: [courseRow({ deleted_at: '2026-12-15T11:00:00Z' })],
      progress: [progressRow({ lesson_key: 'bad-key' })],
      schedule: [scheduleRow({ due_date: 'bad' })],
    });
    const state = cloudRowsToState(deletedCourse);
    expect(state.courses).toEqual([]);
    expect(state.progress).toEqual({});
    expect(state.schedule).toEqual({});
  });
});

describe('fetchAllPages', () => {
  it('loads records beyond a single Supabase page', async () => {
    const records = Array.from({ length: 1_050 }, (_, index) => ({ id: String(index) }));
    const ranges: Array<[number, number]> = [];

    const result = await fetchAllPages(async (from, to) => {
      ranges.push([from, to]);
      return records.slice(from, to + 1);
    });

    expect(result).toEqual(records);
    expect(ranges).toEqual([
      [0, 499],
      [500, 999],
      [1_000, 1_499],
    ]);
  });
});
