import { describe, expect, it } from 'vitest';
import type { AppState, Course } from '../types';
import { demoBlueprint } from '../data/demo';
import { applyBackup, parseBackupText, previewState, backupFilename } from './backup';
import { emptyProgress } from './store';
import { libraryToJson } from './export';

function makeCourse(id = 'course-1', title = 'Курс'): Course {
  return {
    schema: 'course-blueprint/v1',
    id,
    title,
    createdAt: 1,
    source: 'import',
    modules: [
      {
        title: 'Модуль 1',
        lessons: [
          {
            title: 'Урок 1',
            type: 'reading',
            estimated_minutes: 30,
            content: 'Текст урока',
            resources: [],
          },
          {
            title: 'Урок 2',
            type: 'quiz',
            estimated_minutes: 15,
            content: '',
            resources: [],
          },
        ],
      },
    ],
  };
}

function makeState(): AppState {
  const course = makeCourse();
  return {
    courses: [course],
    progress: {
      [course.id]: {
        ...emptyProgress(),
        done: { '0.0': true },
        notes: { '0.0': 'Заметка к уроку' },
        lessonNoteItems: {
          '0.0': [
            { id: 'note-1', text: 'Дополнительная заметка', createdAt: 1, updatedAt: 2 },
          ],
        },
        courseNote: 'Заметка курса',
        courseNoteItems: [{ id: 'note-2', text: 'Ещё заметка', createdAt: 1, updatedAt: 2 }],
        blocks: [{ id: 'block-1', title: 'Шпаргалка', content: '## Текст', createdAt: 1 }],
        term: { start: '2026-12-20', deadline: '2027-01-17' },
        readingPositions: { '0.0': 320 },
        annotations: [
          {
            id: 'a1',
            lessonKey: '0.0',
            blockIndex: 0,
            selectedText: 'Текст',
            startOffset: 0,
            endOffset: 5,
            type: 'note',
            noteText: 'Заметка к фрагменту',
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        quiz: {
          '0.1': { bestScore: 100, lastScore: 100, attempts: 1, passed: true, updatedAt: 1 },
        },
      },
    },
    schedule: { [`${course.id}::0.0`]: '2026-12-22' },
  };
}

describe('backup', () => {
  it('сохраняет и восстанавливает библиотеку в формате v2', () => {
    const state = makeState();
    const raw = JSON.parse(
      libraryToJson(state, new Date('2026-12-21T10:00:00.000Z')),
    ) as Record<string, unknown>;

    expect(raw.schema).toBe('pointer-backup/v2');
    expect(raw.version).toBe(2);

    const parsed = parseBackupText(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.sourceVersion).toBe(2);
    expect(parsed.preview).toMatchObject({
      courses: 1,
      lessons: 2,
      notes: 5,
      annotations: 1,
      scheduleEntries: 1,
    });
    expect(parsed.state).toEqual(state);
    expect(applyBackup(makeState(), parsed.state, 'replace')).toEqual(state);
  });

  it('читает старый формат pointer-backup/v1', () => {
    const state = makeState();
    const legacy = {
      schema: 'pointer-backup/v1',
      exportedAt: '2026-12-19T10:00:00.000Z',
      courses: state.courses,
      progress: state.progress,
      schedule: state.schedule,
    };
    const parsed = parseBackupText(JSON.stringify(legacy));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.sourceVersion).toBe(1);
    expect(parsed.state.courses[0].title).toBe('Курс');
    expect(parsed.state.schedule).toEqual(state.schedule);
  });

  it('не включает AI-ключи и посторонние поля в резервную копию', () => {
    const state = { ...makeState(), apiKey: 'sk-secret', aiSettings: { key: 'sk-secret' } };
    const raw = libraryToJson(state as unknown as AppState);
    expect(raw).not.toContain('sk-secret');
    expect(raw).not.toContain('apiKey');
    expect(Object.keys(JSON.parse(raw) as object).sort()).toEqual([
      'courses',
      'exportedAt',
      'progress',
      'schedule',
      'schema',
      'version',
    ]);
  });

  it('понимает понятные ошибки с путями для битой копии', () => {
    expect(parseBackupText('{не json')).toEqual({
      ok: false,
      issues: [{ path: '$', message: 'Это не корректный JSON: проверьте файл резервной копии.' }],
    });

    const broken = {
      schema: 'pointer-backup/v2',
      version: 2,
      courses: [{ id: 'c1', title: '', modules: [] }],
      progress: { c1: { done: { '0.0': 'yes' } } },
      schedule: { 'c1::0.0': '20.12.2026' },
    };
    const parsed = parseBackupText(JSON.stringify(broken));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    const paths = parsed.issues.map((issue) => issue.path);
    expect(paths).toContain('courses[0].title');
    expect(paths).toContain('courses[0].modules');
    expect(paths).toContain('progress["c1"].done["0.0"]');
    expect(paths).toContain('schedule["c1::0.0"]');
  });

  it('отклоняет неизвестную версию и схему', () => {
    const wrongVersion = parseBackupText(
      JSON.stringify({ schema: 'pointer-backup/v2', version: 3, courses: [], progress: {}, schedule: {} }),
    );
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) expect(wrongVersion.issues[0].path).toBe('version');

    const wrongSchema = parseBackupText(JSON.stringify({ schema: 'other', courses: [] }));
    expect(wrongSchema.ok).toBe(false);
    if (!wrongSchema.ok) expect(wrongSchema.issues[0].path).toBe('schema');
  });

  it('в режиме «добавить» копирует совпадающий курс с новым id и переносит прогресс', () => {
    const current = makeState();
    const incoming = makeState();
    incoming.courses = [makeCourse('course-1', 'Курс из копии')];
    incoming.progress = {
      'course-1': { ...emptyProgress(), notes: { '0.0': 'Из копии' } },
    };
    incoming.schedule = { 'course-1::0.0': '2026-12-25' };

    const merged = applyBackup(current, incoming, 'add', () => 'course-copy');
    expect(merged.courses.map((course) => course.id)).toEqual(['course-1', 'course-copy']);
    expect(merged.progress['course-1'].notes['0.0']).toBe('Заметка к уроку');
    expect(merged.progress['course-copy'].notes['0.0']).toBe('Из копии');
    expect(merged.schedule['course-1::0.0']).toBe('2026-12-22');
    expect(merged.schedule['course-copy::0.0']).toBe('2026-12-25');
  });

  it('предупреждает о сиротских записях и формирует имя файла', () => {
    const state = makeState();
    state.progress.orphan = emptyProgress();
    state.schedule['missing::0.0'] = '2026-12-22';
    const preview = previewState(state);
    expect(preview.warnings.join(' ')).toContain('без курса');
    expect(backupFilename(new Date(2026, 11, 21))).toBe('pointer-backup-2026-12-21.json');
  });

  it('демо-план из libraryToJson остаётся пригодным для импорта как курс', () => {
    const state = makeState();
    const text = JSON.stringify({ ...state.courses[0], id: undefined });
    const parsed = parseBackupText(
      JSON.stringify({
        schema: 'pointer-backup/v2',
        version: 2,
        courses: [{ ...state.courses[0], modules: structuredClone(demoBlueprint.modules) }],
        progress: {},
        schedule: {},
      }),
    );
    expect(text).not.toContain('undefined');
    expect(parsed.ok).toBe(true);
  });
});
